const crypto = require("node:crypto");
const sharp = require("sharp");
const { ApiError } = require("../../../../common/errors");
const {
  MAIN_IMAGE_MODULE,
  MAIN_IMAGE_RATIOS,
  MAIN_IMAGE_TASK_TYPE,
  MAIN_IMAGE_MULTIVIEW_TASK_TYPE,
} = require("../constants.js");
const { validateGenerateDto, validateUploadDto } = require("../dto/main-image.dto.js");
const { MainImageFileCenterAdapter } = require("./main-image-file-center.adapter.js");
const { MainImageModelGatewayAdapter } = require("./main-image-model-gateway.adapter.js");

function now() {
  return new Date().toISOString();
}

function id(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}

function cleanList(values = []) {
  return values.map((value) => String(value || "").trim()).filter(Boolean);
}

function fail(code, message, statusCode = 400) {
  throw new ApiError(code, message, statusCode);
}

function pngDataUrl(buffer) {
  return `data:image/png;base64,${buffer.toString("base64")}`;
}

function fitInside(sourceWidth, sourceHeight, boxWidth, boxHeight) {
  const scale = Math.min(boxWidth / sourceWidth, boxHeight / sourceHeight, 1);
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
  };
}

function layoutForCount(count) {
  if (count <= 1) return [{ left: 180, top: 180, width: 1080, height: 1080 }];
  if (count === 2) {
    return [
      { left: 90, top: 240, width: 585, height: 960 },
      { left: 765, top: 240, width: 585, height: 960 },
    ];
  }
  return [
    { left: 88, top: 88, width: 586, height: 586 },
    { left: 766, top: 88, width: 586, height: 586 },
    { left: 88, top: 766, width: 586, height: 586 },
    { left: 766, top: 766, width: 586, height: 586 },
  ];
}

class MainImageService {
  constructor({ repository, fileCenter, modelGateway } = {}) {
    this.repository = repository;
    this.fileCenter = fileCenter || new MainImageFileCenterAdapter({ repository });
    this.modelGateway = new MainImageModelGatewayAdapter(modelGateway);
  }

  async uploadFile(body) {
    const validation = validateUploadDto(body);
    if (!validation.ok) {
      fail("MAIN_IMAGE_UPLOAD_INVALID", validation.errors.join(" "));
    }
    return {
      asset: await this.fileCenter.saveDataUrl({
        dataUrl: body.dataUrl,
        originalName: body.originalName,
        purpose: body.purpose,
        tenantId: body.tenantId || "default",
        createdBy: body.createdBy || "system",
      }),
    };
  }

  async createMultiViewReference(body) {
    const tenantId = body.tenantId || "default";
    const sourceGroups = [
      {
        fileIds: cleanList(body.cutoutFileIds),
        allowedPurposes: ["main_image_product_cutout"],
        label: "抠图图",
      },
      {
        fileIds: cleanList(body.productFileIds),
        allowedPurposes: ["main_image_product_original"],
        label: "商品图",
      },
    ];
    const sourceFiles = await this.validateSourceFiles(sourceGroups, tenantId);
    if (!sourceFiles.length) {
      fail("MAIN_IMAGE_MULTIVIEW_INVALID", "请先上传商品图或完成抠图后再生成多视角融合图。");
    }

    const taskId = id("miv");
    const createdAt = now();
    const defaultPrompt = [
      "生成一张多视角商品参考板，而不是重新设计商业主图。",
      "优先直接使用输入商品图/抠图图，保持原始清晰度、颜色、结构、材质和比例。",
      "固定 1:1 画布，商品必须完整放入每个区域，四周保留安全边距，禁止裁切、拉伸、降低透明度或过曝。",
      "白色、银色、浅色商品必须保持原色和边缘层次，不得变黑，也不得被纯白背景淹没。",
      "多个视角按整齐网格排版，背景使用很浅的中性灰，禁止平台 Logo、认证标识、夸大功能文字和无关装饰。",
    ].join("\n");
    const prompt = String(body.prompt || "").trim() || defaultPrompt;
    const sourceFileIds = sourceFiles.map((file) => file.fileId).slice(0, 8);

    await this.repository.createTask({
      id: id("mit"),
      tenantId,
      recordId: null,
      jobId: taskId,
      type: MAIN_IMAGE_MULTIVIEW_TASK_TYPE,
      module: MAIN_IMAGE_MODULE,
      status: "pending",
      progress: 0,
      inputSummary: `多视角融合参考图，素材 ${sourceFileIds.length} 张`,
      sourceFileIds,
      prompt,
      modelConfigId: body.modelConfigId,
      createdBy: body.createdBy || "system",
      createdAt,
      updatedAt: createdAt,
    });

    return { taskId, status: "pending", progress: 0, message: "融合图任务已创建，后台生成中。" };
  }

  async composeMultiViewReference(sourceFiles) {
    const selected = sourceFiles.filter((file) => file && file.storagePath).slice(0, 4);
    if (!selected.length) throw new Error("没有可用于融合的图片素材。");

    const slots = layoutForCount(selected.length);
    const composites = [];

    for (const [index, file] of selected.entries()) {
      const metadata = await sharp(file.storagePath).metadata();
      const fitted = fitInside(metadata.width || 1, metadata.height || 1, slots[index].width, slots[index].height);
      const image = await sharp(file.storagePath)
        .resize(fitted.width, fitted.height, {
          fit: "inside",
          withoutEnlargement: true,
        })
        .png()
        .toBuffer();
      composites.push({
        input: image,
        left: Math.round(slots[index].left + (slots[index].width - fitted.width) / 2),
        top: Math.round(slots[index].top + (slots[index].height - fitted.height) / 2),
      });
    }

    return sharp({
      create: {
        width: 1440,
        height: 1440,
        channels: 4,
        background: { r: 246, g: 247, b: 244, alpha: 1 },
      },
    })
      .composite(composites)
      .png()
      .toBuffer();
  }

  async runMultiViewReferenceTask(taskId) {
    const task = await this.repository.findTask(taskId);
    if (!task) throw new Error("融合图任务不存在。");

    try {
      await this.repository.updateTask(taskId, { status: "running", progress: 15 });
      const sourceFiles = (await Promise.all(
        (task.sourceFileIds || []).map((fileId) => this.repository.findFile(fileId)),
      )).filter((file) => file && file.storagePath);
      await this.repository.updateTask(taskId, { status: "running", progress: 55 });
      const buffer = await this.composeMultiViewReference(sourceFiles);
      const saved = await this.fileCenter.saveDataUrl({
        dataUrl: pngDataUrl(buffer),
        originalName: "多视角融合参考图.png",
        purpose: "main_image_multiview_reference",
        tenantId: task.tenantId || "default",
        createdBy: task.createdBy || "system",
        taskId,
      });
      await this.repository.updateTask(taskId, {
        status: "succeeded",
        progress: 100,
        outputSummary: "多视角融合参考图已生成，使用固定清晰排版，未重绘商品。",
        outputAsset: saved,
      });
      return saved;
    } catch (err) {
      const message = err instanceof Error ? err.message : "多视角融合图生成失败。";
      await this.repository.updateTask(taskId, { status: "failed", progress: 100, errorMessage: message });
      throw err;
    }
  }

  async createGeneration(body) {
    const validation = validateGenerateDto(body);
    if (!validation.ok) {
      fail("MAIN_IMAGE_GENERATE_INVALID", validation.errors.join(" "));
    }

    const taskId = id("job");
    const recordId = id("mi");
    const createdAt = now();
    const tenantId = body.tenantId || "default";
    const sourceFiles = await this.validateSourceFiles([
      {
        fileIds: cleanList(body.referenceFileIds),
        allowedPurposes: ["main_image_reference", "main_image_multiview_reference"],
        label: "参考图",
      },
      {
        fileIds: cleanList(body.productFileIds),
        allowedPurposes: ["main_image_product_original"],
        label: "商品图",
      },
      {
        fileIds: cleanList(body.cutoutFileIds),
        allowedPurposes: ["main_image_product_cutout"],
        label: "抠图图",
      },
    ], tenantId);
    const sourceFileIds = sourceFiles.map((file) => file.fileId);
    const prompt = this.buildPrompt(body);

    const record = {
      id: recordId,
      tenantId,
      taskId,
      status: "running",
      reviewStatus: "approved",
      productTitle: body.productTitle,
      sellingPoints: cleanList(body.sellingPoints),
      priceText: body.priceText || "",
      stylePreset: body.stylePreset || "爆款卖点型",
      requirements: body.requirements,
      outputRatios: body.outputRatios,
      sourceFileIds,
      generatedAssets: [],
      prompt,
      modelConfigId: body.modelConfigId,
      createdBy: body.createdBy,
      createdAt,
      updatedAt: createdAt,
    };

    await this.repository.createRecord(record);
    await this.repository.createTask({
      id: id("mit"),
      tenantId: body.tenantId,
      recordId,
      jobId: taskId,
      type: MAIN_IMAGE_TASK_TYPE,
      module: MAIN_IMAGE_MODULE,
      status: "pending",
      progress: 0,
      inputSummary: `主图生成：${body.productTitle}，尺寸 ${body.outputRatios.join("、")}`,
      createdAt,
      updatedAt: createdAt,
    });

    return { recordId, taskId, status: "pending" };
  }

  buildPrompt(input) {
    const points = cleanList(input.sellingPoints).map((point, index) => `${index + 1}. ${point}`).join("\n");
    return [
      String(input.systemPrompt || "").trim() || "你是电商主图设计师，请生成真实可信的商品主图。",
      `商品标题：${input.productTitle}`,
      `卖点：\n${points}`,
      input.priceText ? `价格/活动：${input.priceText}` : "",
      `风格：${input.stylePreset || "爆款卖点型"}`,
      `设计要求：${input.requirements}`,
      `素材使用逻辑：商品主体以${cleanList(input.cutoutFileIds).length ? "抠图商品图" : "商品原图"}为准；参考主图只学习构图、背景、光感和排版，不复制参考图里的商品。`,
      cleanList(input.referenceFileIds).length ? `参考主图数量：${cleanList(input.referenceFileIds).length} 张。` : "",
      "硬性要求：保持原商品颜色、外观、结构、材质和比例一致；白色商品不得变黑；不要添加未授权品牌、平台标识、虚假认证或夸大功效。",
    ].filter(Boolean).join("\n");
  }

  async validateSourceFiles(groups, tenantId) {
    const files = [];
    for (const group of groups) {
      for (const fileId of group.fileIds) {
        const file = await this.repository.findFile(fileId);
        if (!file || !file.storagePath) {
          fail("MAIN_IMAGE_SOURCE_FILE_INVALID", `${group.label}不存在或已失效：${fileId}`);
        }
        if (file.tenantId !== tenantId) {
          fail("MAIN_IMAGE_SOURCE_FILE_FORBIDDEN", `${group.label}不属于当前租户，请重新上传。`, 403);
        }
        if (!group.allowedPurposes.includes(file.purpose)) {
          fail("MAIN_IMAGE_SOURCE_FILE_PURPOSE_INVALID", `${group.label}用途不正确，请重新选择素材。`);
        }
        files.push(file);
      }
    }
    return files;
  }

  async runGenerationTask(taskId) {
    const task = await this.repository.findTask(taskId);
    if (!task) throw new Error("任务不存在。");
    const record = await this.repository.findRecord(task.recordId);
    if (!record) throw new Error("生成记录不存在。");

    try {
      await this.repository.updateTask(taskId, { status: "running", progress: 10 });
      const generatedAssets = [];

      for (const [index, ratio] of record.outputRatios.entries()) {
        const size = MAIN_IMAGE_RATIOS[ratio];
        const sourceFiles = (await Promise.all(
          record.sourceFileIds.map((fileId) => this.repository.findFile(fileId)),
        )).filter((file) => file && file.storagePath);
        await this.repository.updateTask(taskId, {
          status: "running",
          progress: 20 + Math.round((index / record.outputRatios.length) * 60),
        });
        const result = await this.modelGateway.generateImage({
          module: MAIN_IMAGE_MODULE,
          purpose: "main_image_generation",
          tenantId: record.tenantId,
          taskId,
          ratio,
          width: size.width,
          height: size.height,
          prompt: `${record.prompt}\n输出尺寸：${ratio}，${size.width}x${size.height}`,
          sourceFileIds: record.sourceFileIds,
          sourceFiles,
          modelConfigId: record.modelConfigId,
        });
        const saved = await this.fileCenter.saveDataUrl({
          dataUrl: result.dataUrl,
          originalName: `${record.productTitle}-${ratio}.png`,
          purpose: "main_image_generated",
          tenantId: record.tenantId,
          createdBy: record.createdBy,
          taskId,
        });
        generatedAssets.push({
          id: id("mia"),
          fileId: saved.fileId,
          ratio,
          width: size.width,
          height: size.height,
          previewUrl: saved.previewUrl,
          downloadUrl: saved.downloadUrl,
        });
        if (result.modelName || result.modelConfigId) {
          await this.repository.updateRecord(record.id, {
            modelName: result.modelName,
            modelConfigId: result.modelConfigId || record.modelConfigId,
          });
        }
      }

      const updated = await this.repository.updateRecord(record.id, {
        status: "succeeded",
        generatedAssets,
      });
      await this.repository.updateTask(taskId, {
        status: "succeeded",
        progress: 100,
        outputSummary: `已生成 ${generatedAssets.length} 张主图。`,
      });
      return updated;
    } catch (err) {
      const message = err instanceof Error ? err.message : "主图生成失败。";
      await this.repository.updateRecord(record.id, { status: "failed", errorMessage: message });
      await this.repository.updateTask(taskId, { status: "failed", progress: 100, errorMessage: message });
      throw err;
    }
  }

  async getTaskSnapshot(taskId) {
    const task = await this.repository.findTask(taskId);
    if (!task) return null;
    const record = task.recordId ? await this.repository.findRecord(task.recordId) : null;
    return {
      taskId,
      recordId: task.recordId,
      status: task.status,
      progress: task.progress,
      message: task.outputSummary || task.inputSummary || "",
      result: record,
      asset: task.outputAsset,
      taskType: task.type,
      errorMessage: task.errorMessage,
    };
  }

  listRecords(query) {
    return this.repository.listRecords(query);
  }
}

module.exports = {
  MainImageService,
};
