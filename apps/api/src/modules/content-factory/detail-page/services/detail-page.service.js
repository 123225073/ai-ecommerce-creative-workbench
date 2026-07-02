const {
  DETAIL_PAGE_TASK_TYPES,
  findCopyRiskNotes,
  normalizeTargetImageRatio,
  validateProjectInput,
  validateScreenCopyInput,
} = require("../dto/detail-page.dto.js");
const {
  assertCanUseDetailPage,
  assertDetailPageModuleEnabled,
  assertFileCenterIds,
} = require("../policies/detail-page.policy.js");

const defaultJobCenter = {
  async createJob(input) {
    return {
      id: `job_pending_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      ...input,
      status: "pending",
    };
  },
};

function isActiveTaskStatus(status) {
  return ["pending", "running", "retrying"].includes(status);
}

class DetailPageService {
  constructor({ repository, jobCenter = defaultJobCenter, moduleConfig = {} }) {
    this.repository = repository;
    this.jobCenter = jobCenter;
    this.moduleConfig = moduleConfig;
    this.pendingTaskCreations = new Map();
  }

  createProject(rawInput, context = {}) {
    assertDetailPageModuleEnabled(this.moduleConfig);
    assertCanUseDetailPage(context.user);
    const input = validateProjectInput(rawInput);
    assertFileCenterIds(input.referenceFileIds);
    assertFileCenterIds(input.productMaterialFileIds);
    return this.repository.createProject(input);
  }

  getProjectDetail(projectId) {
    const project = this.repository.requireProject(projectId);
    return {
      project,
      screens: this.repository.listScreens(projectId),
      tasks: this.repository.listTasks(projectId),
      generatedImageHistory: this.repository.listGeneratedImageHistory(projectId),
    };
  }

  async createStructureTask(projectId, context = {}) {
    assertCanUseDetailPage(context.user);
    const project = this.repository.requireProject(projectId);
    const pendingKey = `${projectId}:structure`;
    if (this.pendingTaskCreations.has(pendingKey)) {
      return this.pendingTaskCreations.get(pendingKey);
    }
    const existingTask = this.repository.listTasks(projectId).find((task) => (
      task.type === DETAIL_PAGE_TASK_TYPES.STRUCTURE && isActiveTaskStatus(task.status)
    ));
    if (existingTask) return existingTask;
    const creation = (async () => {
      const job = await this.jobCenter.createJob({
        type: DETAIL_PAGE_TASK_TYPES.STRUCTURE,
        module: "content-factory/detail-page",
        input: {
          projectId,
          tenantId: project.tenantId,
          targetScreenCount: project.targetScreenCount,
        },
      });
      this.repository.updateProject(projectId, { status: "running" });
      return this.repository.createTask({
        tenantId: project.tenantId,
        projectId,
        jobId: job.id,
        type: DETAIL_PAGE_TASK_TYPES.STRUCTURE,
        inputSummary: `生成 ${project.targetScreenCount} 个详情页分屏结构和文案`,
      });
    })();
    this.pendingTaskCreations.set(pendingKey, creation);
    try {
      return await creation;
    } finally {
      this.pendingTaskCreations.delete(pendingKey);
    }
  }

  updateScreenCopy(projectId, screenId, rawInput, context = {}) {
    assertCanUseDetailPage(context.user);
    const input = validateScreenCopyInput(rawInput);
    const riskNotes = findCopyRiskNotes(`${input.title}\n${input.bodyCopy}\n${input.visualPrompt}`);
    return this.repository.updateScreen(projectId, screenId, {
      ...input,
      riskNotes,
      reviewStatus: riskNotes.length ? "reviewing" : "draft",
    });
  }

  async createScreenImageTask(projectId, screenId, context = {}, options = {}) {
    assertCanUseDetailPage(context.user);
    const project = this.repository.requireProject(projectId);
    const screen = this.repository.requireScreen(projectId, screenId);
    const targetImageRatio = normalizeTargetImageRatio(options.targetImageRatio || project.targetImageRatio);
    const pendingKey = `${projectId}:screen-image:${screenId}`;
    if (this.pendingTaskCreations.has(pendingKey)) {
      return this.pendingTaskCreations.get(pendingKey);
    }
    const existingTask = this.repository.listTasks(projectId).find((task) => (
      task.screenId === screenId &&
      task.type === DETAIL_PAGE_TASK_TYPES.SCREEN_IMAGE &&
      isActiveTaskStatus(task.status)
    ));
    if (existingTask) return existingTask;
    const creation = (async () => {
      if (project.targetImageRatio !== targetImageRatio) {
        this.repository.updateProject(projectId, { targetImageRatio });
      }
      this.repository.updateScreen(projectId, screenId, {
        imageFileId: undefined,
        reviewStatus: "reviewing",
      });
      const job = await this.jobCenter.createJob({
        type: DETAIL_PAGE_TASK_TYPES.SCREEN_IMAGE,
        module: "content-factory/detail-page",
        input: {
          projectId,
          screenId,
          tenantId: project.tenantId,
          targetImageRatio,
          sourceFileIds: [...project.productMaterialFileIds, ...screen.sourceFileIds, ...project.referenceFileIds],
        },
      });
      return this.repository.createTask({
        tenantId: project.tenantId,
        projectId,
        screenId,
        jobId: job.id,
        type: DETAIL_PAGE_TASK_TYPES.SCREEN_IMAGE,
        inputSummary: `生成第 ${screen.screenNo} 屏图片：${screen.title}（${targetImageRatio}）`,
      });
    })();
    this.pendingTaskCreations.set(pendingKey, creation);
    try {
      return await creation;
    } finally {
      this.pendingTaskCreations.delete(pendingKey);
    }
  }

  async createExportTask(projectId, context = {}) {
    assertCanUseDetailPage(context.user);
    const project = this.repository.requireProject(projectId);
    const screens = this.repository.listScreens(projectId);
    if (!screens.some((screen) => screen.imageFileId)) {
      throw new Error("还没有可导出的分屏图片。");
    }
    const job = await this.jobCenter.createJob({
      type: DETAIL_PAGE_TASK_TYPES.EXPORT_SCREENS,
      module: "content-factory/detail-page",
      input: {
        projectId,
        tenantId: project.tenantId,
        imageFileIds: screens.map((screen) => screen.imageFileId).filter(Boolean),
      },
    });
    const task = this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      jobId: job.id,
      type: DETAIL_PAGE_TASK_TYPES.EXPORT_SCREENS,
      inputSummary: "导出详情页分屏图片包",
    });
    const exportRow = this.repository.createExport({
      tenantId: project.tenantId,
      projectId,
      jobId: job.id,
      fileId: `detail_export_${projectId}_${Date.now()}.zip`,
      status: "succeeded",
    });
    const finishedTask = this.repository.updateTask(task.id, {
      status: "succeeded",
      progress: 100,
      outputSummary: `已创建 ${screens.filter((screen) => screen.imageFileId).length} 张分屏图片的导出包记录`,
    });
    return { task: finishedTask, export: exportRow };
  }
}

module.exports = {
  DetailPageService,
};
