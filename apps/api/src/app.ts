import { createReadStream, existsSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { AuthModule } from "./modules/auth/auth.module";
import { FileModule } from "./modules/files/file.module";
import { ModelGatewayModule } from "./modules/model-gateway/model-gateway.module";
import { JobModule } from "./modules/jobs/job.module";
import { AuditLogModule } from "./modules/audit-logs/audit-log.module";
import { CustomerServiceModule } from "./modules/customer-service/customer-service.module";
import {
  buildContext,
  readJsonBody,
  sendFailure,
  sendSuccess,
  type RequestContext,
} from "./common/http";
import { ApiError, badRequest, notFound } from "./common/errors";

const { createMainImageModule } = require("./modules/content-factory/main-image");
const { createDetailPageModule } = require("./modules/content-factory/detail-page/module.js");
const { createImageTranslationModule } = require("./modules/content-factory/image-translation/module.js");
const { createBasicVideoModule } = require("./modules/content-factory/basic-video/module.js");
const { createAdvancedVideoModule } = require("./modules/content-factory/advanced-video/module.js");
const {
  executeScreenImageJob,
  executeStructureJob,
} = require("./modules/content-factory/detail-page/jobs/detail-page.jobs.js");

const API_PREFIX = "/api/v1";

type FileStreamResponse = {
  kind: "file-stream";
  path: string;
  mimeType: string;
  filename: string;
  disposition: "inline" | "attachment";
};

function optionalString(value: unknown) {
  return typeof value === "string" && value ? value : undefined;
}

function parseDetailScreens(text: string) {
  const cleaned = String(text || "")
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const candidates = [
    cleaned,
    cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1),
    cleaned.slice(cleaned.indexOf("["), cleaned.lastIndexOf("]") + 1),
  ].filter((item) => item && item.length > 1);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (Array.isArray(parsed)) return { screens: parsed };
      if (Array.isArray(parsed?.screens)) return { screens: parsed.screens };
    } catch {
      // 详情页任务内置兜底结构，模型输出不是 JSON 时让业务任务继续可用。
    }
  }

  return { screens: [] };
}

export class ApiApp {
  private readonly auth = new AuthModule();
  private readonly files = new FileModule();
  private readonly modelGateway = new ModelGatewayModule();
  private readonly jobs = new JobModule();
  private readonly auditLogs = new AuditLogModule();
  private readonly customerService = new CustomerServiceModule();
  private readonly mainImages = createMainImageModule({ modelGateway: this.modelGateway });
  private readonly detailPages = createDetailPageModule();
  private readonly imageTranslations = createImageTranslationModule({ modelGateway: this.modelGateway });
  private readonly basicVideos = createBasicVideoModule({ modelGateway: this.modelGateway });
  private readonly advancedVideos = createAdvancedVideoModule({ modelGateway: this.modelGateway });
  private readonly detailPageModelGateway = {
    chat: async (input: Record<string, unknown>) => {
      const result = await this.modelGateway.chat({
        module: "content-factory/detail-page",
        purpose: "structure_generation",
        tenantId: String(input.tenantId || "tenant_demo"),
        taskId: optionalString(input.taskId),
        systemPrompt: [
          "你是电商详情页策划，只能基于用户提供的卖点、参数和资料生成。",
          "请只返回 JSON，格式为 {\"screens\":[{\"role\":\"hero\",\"title\":\"\",\"bodyCopy\":\"\",\"visualPrompt\":\"\"}]}。",
          "禁止编造参数、医疗效果、绝对化承诺和无来源认证。",
        ].join("\n"),
        userText: String(input.prompt || input.userText || ""),
      });
      return parseDetailScreens(result.text);
    },
    generateImage: async (input: Record<string, unknown>) => this.modelGateway.generateImage({
      module: "content-factory/detail-page",
      purpose: "screen_image_generation",
      tenantId: String(input.tenantId || "tenant_demo"),
      taskId: optionalString(input.taskId),
      width: 1200,
      height: 1600,
      prompt: String(input.prompt || ""),
    }),
  };
  private readonly detailPageFileCenter = {
    async saveGeneratedFile(input: Record<string, unknown>) {
      return {
        id: `file_detail_page_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        originalName: "detail-page-screen.png",
        module: input.module,
        purpose: input.purpose,
        jobId: input.taskId,
      };
    },
  };

  createServer() {
    return createServer((req, res) => {
      void this.handle(req, res);
    });
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    this.applyCorsHeaders(res);
    if ((req.method ?? "").toUpperCase() === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    const context = buildContext(req);

    try {
      const data = await this.route(req, context);
      if (this.isFileStreamResponse(data)) {
        this.sendFileStream(res, data);
        return;
      }
      sendSuccess(res, context.requestId, data);
    } catch (error) {
      sendFailure(res, context.requestId, error);
    }
  }

  private async route(req: IncomingMessage, context: RequestContext) {
    const path = context.path;
    const method = context.method.toUpperCase();

    if (path === `${API_PREFIX}/health` && method === "GET") {
      return {
        status: "ok",
        service: "AI ecommerce workbench API",
        version: "0.1.0",
        modules: {
          auth: "ready",
          files: "ready",
          modelGateway: "ready",
          jobs: "ready",
          auditLogs: "ready",
          customerService: "ready",
          mainImages: "ready",
          detailPages: "ready",
          imageTranslations: "ready",
          basicVideos: "ready",
          advancedVideos: "ready",
        },
        timestamp: new Date().toISOString(),
      };
    }

    if (path === `${API_PREFIX}/auth/me` && method === "GET") {
      return this.auth.me(context);
    }
    if (path === `${API_PREFIX}/auth/users` && method === "GET") {
      return this.auth.listUsers(context);
    }
    if (path === `${API_PREFIX}/auth/roles` && method === "GET") {
      return this.auth.listRoles(context);
    }
    if (path === `${API_PREFIX}/auth/permissions` && method === "GET") {
      return this.auth.listPermissions();
    }

    if (path === `${API_PREFIX}/files` && method === "GET") {
      return this.files.list(context);
    }
    if (path === `${API_PREFIX}/files` && method === "POST") {
      return this.files.create(req, context);
    }
    const fileStreamMatch = path.match(new RegExp(`^${API_PREFIX}/files/([^/]+)/(preview|download)$`));
    if (fileStreamMatch && method === "GET") {
      const [, fileId, action] = fileStreamMatch;
      const file = await this.findGeneratedFile(fileId);
      if (!file || !file.storagePath || !existsSync(file.storagePath)) {
        throw notFound("File not found");
      }
      return {
        kind: "file-stream",
        path: file.storagePath,
        mimeType: file.mimeType || "application/octet-stream",
        filename: file.originalName || `${fileId}.png`,
        disposition: action === "download" ? "attachment" : "inline",
      };
    }
    if (path.startsWith(`${API_PREFIX}/files/`) && method === "GET") {
      return this.files.get(context, path.split("/").at(-1) ?? "");
    }

    if (path === `${API_PREFIX}/model-gateway/configs` && method === "GET") {
      return this.modelGateway.listConfigs(context);
    }
    if (path === `${API_PREFIX}/model-gateway/settings` && method === "GET") {
      return this.modelGateway.getSettings();
    }
    if (path === `${API_PREFIX}/model-gateway/settings` && method === "POST") {
      return this.modelGateway.saveSettings(req);
    }
    if (path === `${API_PREFIX}/model-gateway/models/list` && method === "POST") {
      return this.modelGateway.listRemoteModels(req);
    }
    if (path === `${API_PREFIX}/model-gateway/test-call` && method === "POST") {
      return this.modelGateway.testCall(req, context);
    }
    if (path === `${API_PREFIX}/model-gateway/call-logs` && method === "GET") {
      return this.modelGateway.listCalls(context);
    }

    if (path === `${API_PREFIX}/jobs` && method === "GET") {
      return this.jobs.list(context);
    }
    if (path === `${API_PREFIX}/jobs` && method === "POST") {
      return this.jobs.create(req, context);
    }
    if (path.startsWith(`${API_PREFIX}/jobs/`) && path.endsWith("/progress") && method === "PATCH") {
      const id = path.split("/").at(-2) ?? "";
      return this.jobs.updateProgress(req, context, id);
    }
    if (path.startsWith(`${API_PREFIX}/jobs/`) && method === "GET") {
      return this.jobs.get(context, path.split("/").at(-1) ?? "");
    }

    if (path === `${API_PREFIX}/audit-logs` && method === "GET") {
      return this.auditLogs.list(context);
    }
    if (path === `${API_PREFIX}/audit-logs` && method === "POST") {
      return this.auditLogs.create(req, context);
    }

    if (path === `${API_PREFIX}/customer-service/knowledge-sources` && method === "GET") {
      return this.customerService.listSources(context);
    }
    if (path === `${API_PREFIX}/customer-service/knowledge-sources` && method === "POST") {
      return this.customerService.createSource(req, context);
    }
    const customerSourceIngestMatch = path.match(new RegExp(`^${API_PREFIX}/customer-service/knowledge-sources/([^/]+)/ingest-tasks$`));
    if (customerSourceIngestMatch && method === "POST") {
      return this.customerService.createIngestTask(customerSourceIngestMatch[1], context);
    }
    if (path === `${API_PREFIX}/customer-service/answer-suggestions` && method === "POST") {
      return this.customerService.createAnswerSuggestion(req, context);
    }
    if (path === `${API_PREFIX}/customer-service/answer-suggestions` && method === "GET") {
      return this.customerService.listSuggestions(context);
    }

    if (path === `${API_PREFIX}/content-factory/main-images/files` && method === "POST") {
      return this.mainImages.service.uploadFile({
        ...(await readJsonBody(req)),
        tenantId: context.tenantId,
        createdBy: context.userId,
      });
    }
    if (path === `${API_PREFIX}/content-factory/main-images/multiview-references` && method === "POST") {
      const created = await this.mainImages.service.createMultiViewReference({
        ...(await readJsonBody(req)),
        tenantId: context.tenantId,
        createdBy: context.userId,
      });
      void this.mainImages.service.runMultiViewReferenceTask(created.taskId).catch(() => undefined);
      return created;
    }
    if (path === `${API_PREFIX}/content-factory/main-images/requirements/optimize` && method === "POST") {
      const body = await readJsonBody<Record<string, unknown>>(req);
      const settings = await this.modelGateway.getSettings();
      const result = await this.modelGateway.chat({
        module: "content-factory/main-image",
        purpose: "prompt_optimize",
        tenantId: context.tenantId,
        systemPrompt: String(body.systemPrompt || settings.designPrompt || ""),
        userText: [
          `商品标题：${String(body.productTitle || "")}`,
          `卖点：${Array.isArray(body.sellingPoints) ? body.sellingPoints.join("、") : ""}`,
          body.priceText ? `价格/活动：${String(body.priceText)}` : "",
          `风格模板：${String(body.stylePreset || "")}`,
          `当前设计要求：${String(body.requirements || "")}`,
        ].filter(Boolean).join("\n"),
        modelConfigId: optionalString(body.modelConfigId),
      });
      return {
        optimizedRequirements: result.text,
        modelName: result.modelName,
        modelConfigId: result.modelConfigId,
      };
    }
    if (path === `${API_PREFIX}/content-factory/main-images/generations` && method === "POST") {
      const created = await this.mainImages.service.createGeneration({
        ...(await readJsonBody(req)),
        tenantId: context.tenantId,
        createdBy: context.userId,
      });
      void this.mainImages.service.runGenerationTask(created.taskId).catch(() => undefined);
      return created;
    }
    if (path.startsWith(`${API_PREFIX}/content-factory/main-images/tasks/`) && method === "GET") {
      const taskId = path.split("/").at(-1) ?? "";
      const snapshot = await this.mainImages.service.getTaskSnapshot(taskId);
      if (!snapshot) throw notFound("Main image task not found");
      return snapshot;
    }
    if (path === `${API_PREFIX}/content-factory/main-images/records` && method === "GET") {
      return this.mainImages.service.listRecords({
        page: Number(context.query.page || 1),
        pageSize: Number(context.query.pageSize || 20),
      });
    }

    if (path === `${API_PREFIX}/content-factory/image-translations/files` && method === "POST") {
      return this.imageTranslationCall(async () =>
        this.imageTranslations.service.saveSourceFile(
          {
            ...(await readJsonBody(req)),
            tenantId: context.tenantId,
            createdBy: context.userId,
          },
          this.contentFactoryContext(context),
        ),
      );
    }

    if (path === `${API_PREFIX}/content-factory/image-translations/projects` && method === "POST") {
      return this.imageTranslations.service.createProject(
        {
          ...(await readJsonBody(req)),
          tenantId: context.tenantId,
          createdBy: context.userId,
        },
        this.contentFactoryContext(context),
      );
    }
    if (path === `${API_PREFIX}/content-factory/image-translations/projects` && method === "GET") {
      return this.imageTranslations.service.listProjects({
        page: Number(context.query.page || 1),
        pageSize: Number(context.query.pageSize || 20),
      });
    }
    const imageTranslationProjectMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/image-translations/projects/([^/]+)$`),
    );
    if (imageTranslationProjectMatch && method === "GET") {
      return this.imageTranslations.service.getProjectDetail(imageTranslationProjectMatch[1]);
    }
    const imageTranslationOcrMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/image-translations/projects/([^/]+)/ocr-tasks$`),
    );
    if (imageTranslationOcrMatch && method === "POST") {
      const task = this.imageTranslations.service.createOcrTask(imageTranslationOcrMatch[1]);
      void this.imageTranslations.service.runOcrTask(task.id).catch((error: Error) => {
        this.imageTranslations.repository.updateTask(task.id, {
          status: "failed",
          errorMessage: error.message,
        });
      });
      return task;
    }
    const imageTranslationRegionMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/image-translations/projects/([^/]+)/regions/([^/]+)$`),
    );
    if (imageTranslationRegionMatch && method === "PATCH") {
      return this.imageTranslations.service.updateRegion(
        imageTranslationRegionMatch[1],
        imageTranslationRegionMatch[2],
        await readJsonBody(req),
      );
    }
    const imageTranslationTaskMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/image-translations/projects/([^/]+)/(translation|render)-tasks$`),
    );
    if (imageTranslationTaskMatch && method === "POST") {
      const [, projectId, taskKind] = imageTranslationTaskMatch;
      if (taskKind === "translation") {
        const task = this.imageTranslations.service.createTranslationTask(projectId);
        void this.imageTranslations.service.runTranslationTask(task.id).catch((error: Error) => {
          this.imageTranslations.repository.updateTask(task.id, {
            status: "failed",
            errorMessage: error.message,
          });
        });
        return task;
      }
      const task = this.imageTranslations.service.createRenderTask(projectId, this.contentFactoryContext(context));
      void this.imageTranslations.service.runRenderTask(task.id, this.contentFactoryContext(context)).catch((error: Error) => {
        this.imageTranslations.repository.updateTask(task.id, {
          status: "failed",
          errorMessage: error.message,
        });
      });
      return task;
    }

    if (path === `${API_PREFIX}/content-factory/basic-videos/files` && method === "POST") {
      return this.basicVideos.service.saveSourceFile(
        {
          ...(await readJsonBody(req)),
          tenantId: context.tenantId,
          createdBy: context.userId,
        },
        this.contentFactoryContext(context),
      );
    }

    if (path === `${API_PREFIX}/content-factory/basic-videos/projects` && method === "POST") {
      return this.basicVideos.service.createProject({
        ...(await readJsonBody(req)),
        tenantId: context.tenantId,
        createdBy: context.userId,
      });
    }
    if (path === `${API_PREFIX}/content-factory/basic-videos/projects` && method === "GET") {
      return this.basicVideos.service.listProjects({
        page: Number(context.query.page || 1),
        pageSize: Number(context.query.pageSize || 20),
      });
    }
    const basicVideoProjectMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/basic-videos/projects/([^/]+)$`),
    );
    if (basicVideoProjectMatch && method === "GET") {
      return this.basicVideos.service.getProjectDetail(basicVideoProjectMatch[1]);
    }
    const basicVideoTaskMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/basic-videos/projects/([^/]+)/(script|storyboard|cover|voiceover|video-generation|composition)-tasks$`),
    );
    if (basicVideoTaskMatch && method === "POST") {
      const [, projectId, taskKind] = basicVideoTaskMatch;
      if (taskKind === "script") {
        const task = this.basicVideos.service.createScriptTask(projectId);
        void this.basicVideos.service.runScriptTask(task.id).catch((error: Error) => {
          this.basicVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      if (taskKind === "storyboard") {
        const task = this.basicVideos.service.createStoryboardTask(projectId);
        void this.basicVideos.service.runStoryboardTask(task.id).catch((error: Error) => {
          this.basicVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      if (taskKind === "cover") {
        const task = this.basicVideos.service.createCoverTask(projectId);
        void this.basicVideos.service.runCoverTask(task.id, this.contentFactoryContext(context)).catch((error: Error) => {
          this.basicVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      if (taskKind === "voiceover") {
        const task = this.basicVideos.service.createVoiceoverTask(projectId);
        void this.basicVideos.service.runVoiceoverTask(task.id).catch((error: Error) => {
          this.basicVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      if (taskKind === "composition") {
        const task = this.basicVideos.service.createCompositionTask(projectId);
        void this.basicVideos.service.runCompositionTask(task.id, this.contentFactoryContext(context)).catch((error: Error) => {
          this.basicVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      const body = await readJsonBody(req);
      const task = this.basicVideos.service.createVideoGenerationTask(projectId, body);
      void this.basicVideos.service.runVideoGenerationTask(task.id, body).catch((error: Error) => {
        this.basicVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
      });
      return task;
    }
    const basicVideoTaskRefreshMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/basic-videos/projects/([^/]+)/video-generation-tasks/([^/]+)/refresh$`),
    );
    if (basicVideoTaskRefreshMatch && method === "POST") {
      const [, projectId, taskId] = basicVideoTaskRefreshMatch;
      return this.basicVideos.service.refreshVideoGenerationTask(projectId, taskId);
    }
    const basicVideoShotMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/basic-videos/projects/([^/]+)/shots/([^/]+)$`),
    );
    if (basicVideoShotMatch && method === "PATCH") {
      return this.basicVideos.service.updateShot(basicVideoShotMatch[1], basicVideoShotMatch[2], await readJsonBody(req));
    }

    if (path === `${API_PREFIX}/content-factory/advanced-videos/projects` && method === "POST") {
      return this.advancedVideos.service.createProject({
        ...(await readJsonBody(req)),
        tenantId: context.tenantId,
        createdBy: context.userId,
      });
    }
    if (path === `${API_PREFIX}/content-factory/advanced-videos/projects` && method === "GET") {
      return this.advancedVideos.service.listProjects({
        page: Number(context.query.page || 1),
        pageSize: Number(context.query.pageSize || 20),
      });
    }
    const advancedVideoProjectMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/advanced-videos/projects/([^/]+)$`),
    );
    if (advancedVideoProjectMatch && method === "GET") {
      return this.advancedVideos.service.getProjectDetail(advancedVideoProjectMatch[1]);
    }
    const advancedVideoTaskMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/advanced-videos/projects/([^/]+)/(reference-analysis|hotspot-analysis|series-plan)-tasks$`),
    );
    if (advancedVideoTaskMatch && method === "POST") {
      const [, projectId, taskKind] = advancedVideoTaskMatch;
      if (taskKind === "reference-analysis") {
        const task = this.advancedVideos.service.createReferenceAnalysisTask(projectId);
        void this.advancedVideos.service.runReferenceAnalysisTask(task.id).catch((error: Error) => {
          this.advancedVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      if (taskKind === "hotspot-analysis") {
        const task = this.advancedVideos.service.createHotspotAnalysisTask(projectId);
        void this.advancedVideos.service.runHotspotAnalysisTask(task.id).catch((error: Error) => {
          this.advancedVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      const task = this.advancedVideos.service.createSeriesPlanTask(projectId);
      void this.advancedVideos.service.runSeriesPlanTask(task.id).catch((error: Error) => {
        this.advancedVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
      });
      return task;
    }
    const advancedVideoEpisodeScriptMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/advanced-videos/projects/([^/]+)/episodes/([^/]+)/script-tasks$`),
    );
    if (advancedVideoEpisodeScriptMatch && method === "POST") {
      const [, projectId, episodeId] = advancedVideoEpisodeScriptMatch;
      const task = this.advancedVideos.service.createEpisodeScriptTask(projectId, episodeId);
      void this.advancedVideos.service.runEpisodeScriptTask(task.id).catch((error: Error) => {
        this.advancedVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
      });
      return task;
    }
    const advancedVideoSendMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/advanced-videos/projects/([^/]+)/episodes/([^/]+)/send-to-basic-video$`),
    );
    if (advancedVideoSendMatch && method === "POST") {
      const [, projectId, episodeId] = advancedVideoSendMatch;
      const detail = this.advancedVideos.service.getProjectDetail(projectId);
      const episode = detail.episodes.find((item: Record<string, unknown>) => item.id === episodeId);
      if (!episode) throw notFound("Advanced video episode not found");
      const script = episode.script as Record<string, unknown>;
      const storyboard = episode.storyboard as Record<string, unknown>;
      const imported = this.basicVideos.service.importFromAdvancedVideo({
        tenantId: context.tenantId,
        createdBy: context.userId,
        productName: detail.project.productName,
        sellingPoints: detail.project.sellingPoints,
        episodeTitle: String(episode.title || ""),
        script,
        storyboard,
        assetRequirements: episode.assetRequirements,
        sourceFileIds: detail.project.referenceFileIds,
        advancedVideoProjectId: projectId,
        advancedVideoEpisodeId: episodeId,
        targetRatio: "9:16",
        targetDurationSeconds: 15,
        targetPlatform: "内容工厂",
        videoType: "product_showcase",
      });
      const updatedEpisode = this.advancedVideos.service.markEpisodeSentToBasicVideo(projectId, episodeId, imported.project.id);
      return {
        episode: updatedEpisode,
        basicVideoProject: imported.project,
        script: imported.script,
        shots: imported.shots,
      };
    }

    if (path === `${API_PREFIX}/content-factory/detail-pages/projects` && method === "POST") {
      return this.detailPageCall(async () =>
        this.detailPages.service.createProject(
          {
            ...(await readJsonBody(req)),
            tenantId: context.tenantId,
            createdBy: context.userId,
          },
          this.detailPageContext(context),
        ),
      );
    }

    const detailProjectMatch = path.match(new RegExp(`^${API_PREFIX}/content-factory/detail-pages/projects/([^/]+)$`));
    if (detailProjectMatch && method === "GET") {
      return this.detailPageCall(() => this.detailPages.service.getProjectDetail(detailProjectMatch[1]));
    }

    const detailStructureTaskMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/detail-pages/projects/([^/]+)/structure-tasks$`),
    );
    if (detailStructureTaskMatch && method === "POST") {
      const projectId = detailStructureTaskMatch[1];
      const task = await this.detailPageCall(() =>
        this.detailPages.service.createStructureTask(projectId, this.detailPageContext(context)),
      );
      void executeStructureJob({
        repository: this.detailPages.repository,
        modelGateway: this.detailPageModelGateway,
        taskId: task.id,
        projectId,
      }).catch((error: Error) => {
        this.detailPages.repository.updateTask(task.id, {
          status: "failed",
          errorMessage: error.message,
        });
      });
      return task;
    }

    const detailCopyMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/detail-pages/projects/([^/]+)/screens/([^/]+)/copy$`),
    );
    if (detailCopyMatch && method === "PATCH") {
      return this.detailPageCall(async () =>
        this.detailPages.service.updateScreenCopy(
          detailCopyMatch[1],
          detailCopyMatch[2],
          await readJsonBody(req),
          this.detailPageContext(context),
        ),
      );
    }

    const detailImageTaskMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/detail-pages/projects/([^/]+)/screens/([^/]+)/image-tasks$`),
    );
    if (detailImageTaskMatch && method === "POST") {
      const [, projectId, screenId] = detailImageTaskMatch;
      const task = await this.detailPageCall(() =>
        this.detailPages.service.createScreenImageTask(projectId, screenId, this.detailPageContext(context)),
      );
      void executeScreenImageJob({
        repository: this.detailPages.repository,
        modelGateway: this.detailPageModelGateway,
        fileCenter: this.detailPageFileCenter,
        taskId: task.id,
        projectId,
        screenId,
      }).catch((error: Error) => {
        this.detailPages.repository.updateTask(task.id, {
          status: "failed",
          errorMessage: error.message,
        });
      });
      return task;
    }

    const detailExportTaskMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/detail-pages/projects/([^/]+)/export-tasks$`),
    );
    if (detailExportTaskMatch && method === "POST") {
      return this.detailPageCall(() =>
        this.detailPages.service.createExportTask(detailExportTaskMatch[1], this.detailPageContext(context)),
      );
    }

    throw notFound(`No route for ${method} ${path}`);
  }

  private detailPageContext(context: RequestContext) {
    return this.contentFactoryContext(context);
  }

  private async detailPageCall<T>(handler: () => Promise<T> | T): Promise<T> {
    try {
      return await handler();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof Error) throw badRequest(error.message);
      throw error;
    }
  }

  private async imageTranslationCall<T>(handler: () => Promise<T> | T): Promise<T> {
    try {
      return await handler();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof Error) throw badRequest(error.message);
      throw error;
    }
  }

  private contentFactoryContext(context: RequestContext) {
    return {
      user: {
        id: context.userId,
        roles: ["operator"],
      },
    };
  }

  private async findGeneratedFile(fileId: string) {
    return (
      await this.mainImages.repository.findFile(fileId) ||
      this.imageTranslations.repository.findFile(fileId) ||
      this.basicVideos.repository.findFile(fileId)
    );
  }

  private isFileStreamResponse(value: unknown): value is FileStreamResponse {
    return Boolean(value && typeof value === "object" && (value as FileStreamResponse).kind === "file-stream");
  }

  private sendFileStream(res: ServerResponse, file: FileStreamResponse) {
    res.statusCode = 200;
    res.setHeader("content-type", file.mimeType);
    res.setHeader("content-disposition", `${file.disposition}; filename="${encodeURIComponent(file.filename)}"`);
    createReadStream(file.path).pipe(res);
  }

  private applyCorsHeaders(res: ServerResponse) {
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-methods", "GET,POST,PATCH,DELETE,OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type,x-request-id,x-tenant-id,x-user-id");
  }
}
