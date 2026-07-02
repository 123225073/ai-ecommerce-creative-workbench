const {
  findCopyRiskNotes,
  imageSizeForRatio,
  normalizeTargetImageRatio,
  SCREEN_ROLES,
} = require("../dto/detail-page.dto.js");

function pickRole(index) {
  const roles = ["hero", "problem", "selling_point", "parameter", "scene"];
  return roles[index] || SCREEN_ROLES[index % SCREEN_ROLES.length];
}

function fallbackScreens(project) {
  const count = project.targetScreenCount || 5;
  return Array.from({ length: count }).map((_, index) => {
    const point = project.sellingPoints[index] || project.sellingPoints[0] || "真实卖点";
    const role = pickRole(index);
    return {
      tenantId: project.tenantId,
      role,
      title: index === 0 ? `${project.productName} 核心卖点` : `${point}`,
      bodyCopy: `围绕“${point}”展开，使用用户提供的真实资料，避免夸大承诺。`,
      visualPrompt: `独立电商商品素材图，第 ${index + 1} 张，主题 ${role}。商品主体完整清晰，单一场景构图，文案最多一句短标题。不要做多宫格、拼贴、分栏、长详情页截图或多张小图。`,
      sourceFileIds: project.productMaterialFileIds,
      reviewStatus: "reviewing",
      riskNotes: [],
    };
  });
}

function buildScreenImagePromptInput({ project, screen, targetImageRatio, imageSize }) {
  return [
    "<任务>",
    "请基于以下真实资料，为当前详情页分屏生成一条可直接交给图片模型的最终生图提示词。",
    "</任务>",
    "<商品资料>",
    `商品名称：${project.productName}`,
    `类目：${project.category || "未填写"}`,
    `真实卖点：${project.sellingPoints.join("；") || "未填写"}`,
    `真实参数：${project.parameters.map((item) => `${item.name}:${item.value}`).join("；") || "未填写"}`,
    `用户设计要求：${project.designRequirement || "未填写"}`,
    "</商品资料>",
    "<当前分屏>",
    `分屏序号：第 ${screen.screenNo} 屏`,
    `分屏角色：${screen.role}`,
    `分屏标题：${screen.title}`,
    `分屏文案：${screen.bodyCopy}`,
    `视觉要求：${screen.visualPrompt}`,
    "</当前分屏>",
    "<输出规格>",
    `目标比例：${targetImageRatio}`,
    `输出尺寸：${imageSize.width}x${imageSize.height}`,
    "</输出规格>",
    "<强制规则>",
    "这是一张独立电商商品素材图，不是详情页长图，不是页面截图。",
    "画面只能有一个完整主场景和一个清晰商品主体，商品主体不要被裁切。",
    "不要多宫格、拼贴、分栏、九宫格、前后对比拼接、很多小图或明显分割线。",
    "参考图只作为产品真实外观、风格、光线、氛围参考；不得复制参考详情页版式和无来源认证。",
    "如需文字，只保留一句短标题或极少量真实卖点。",
    "</强制规则>",
  ].join("\n");
}

function fallbackScreenImagePrompt({ project, screen, targetImageRatio, imageSize }) {
  return [
    "生成类型：电商商品素材图，不是详情页长图，不是页面截图。",
    `目标比例：${targetImageRatio}，输出尺寸：${imageSize.width}x${imageSize.height}。`,
    `商品：${project.productName}`,
    `类目：${project.category || "未填写"}`,
    `真实卖点：${project.sellingPoints.join("；")}`,
    `真实参数：${project.parameters.map((item) => `${item.name}:${item.value}`).join("；") || "无"}`,
    `分屏标题：${screen.title}`,
    `分屏文案：${screen.bodyCopy}`,
    `视觉要求：${screen.visualPrompt}`,
    "构图要求：每一张图都必须是独立完整的商品素材图，只围绕当前分屏侧重点展开；画面只能有一个主场景和一个清晰商品主体，主体不要被裁切。",
    "参考图只用于风格、氛围和可信感参考，不能照抄参考详情页的版式，不能生成长页面、分栏页面、拼贴图、九宫格、多张小图、前后对比拼接或带明显分割线的画面。",
    "文字要求：如需文字，只保留 1 句短标题或极少量商品卖点，不要把整段文案排版进画面。",
    "质量要求：商品外观真实，图片完整、主体清晰、背景干净，不夸大功效，不添加无授权标识。",
  ].join("\n");
}

function cleanFinalImagePrompt(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  const withoutFence = text.replace(/^```(?:json|text|markdown)?\s*/i, "").replace(/```$/i, "").trim();
  try {
    const parsed = JSON.parse(withoutFence);
    if (parsed && typeof parsed === "object") {
      return String(parsed.finalPrompt || parsed.finalImagePrompt || parsed.imagePrompt || parsed.prompt || "").trim();
    }
  } catch {
    // Use plain model text.
  }
  return withoutFence;
}

async function executeStructureJob({ repository, modelGateway, taskId, projectId }) {
  const project = repository.requireProject(projectId);
  repository.updateTask(taskId, { status: "running", progress: 20 });

  const prompt = [
    "你是电商详情页策划，只能基于用户填写的卖点、参数和上传资料生成内容。",
    "请输出 3 到 5 个分屏，每屏包含 role、title、bodyCopy、visualPrompt。",
    "visualPrompt 必须描述一张独立电商商品素材图：单一完整画面、一个主体场景、商品完整可见；禁止描述多宫格、拼贴、分栏、长详情页截图或一张图里分割很多小图。",
    "禁止编造参数、医疗效果、绝对化承诺、无来源认证。",
    `商品：${project.productName}`,
    `卖点：${project.sellingPoints.join("；")}`,
    `参数：${project.parameters.map((item) => `${item.name}:${item.value}`).join("；")}`,
    `设计要求：${project.designRequirement}`,
  ].join("\n");

  let result;
  try {
    result = await modelGateway.chat({
      module: "content-factory/detail-page",
      purpose: "structure_generation",
      tenantId: project.tenantId,
      taskId,
      prompt,
      responseFormat: "json",
    });
  } catch {
    result = { screens: fallbackScreens(project) };
  }

  const fallbackRows = fallbackScreens(project);
  const modelRows = Array.isArray(result?.screens) && result.screens.length
    ? result.screens
    : [];
  const screens = [...modelRows, ...fallbackRows.slice(modelRows.length)];

  const normalized = screens.slice(0, project.targetScreenCount).map((screen, index) => {
    const text = `${screen.title || ""}\n${screen.bodyCopy || ""}\n${screen.visualPrompt || ""}`;
    return {
      tenantId: project.tenantId,
      role: SCREEN_ROLES.includes(screen.role) ? screen.role : pickRole(index),
      title: String(screen.title || `第 ${index + 1} 屏`).trim(),
      bodyCopy: String(screen.bodyCopy || "").trim(),
      visualPrompt: String(screen.visualPrompt || "").trim(),
      sourceFileIds: project.productMaterialFileIds,
      reviewStatus: "reviewing",
      riskNotes: findCopyRiskNotes(text),
    };
  });

  const savedScreens = repository.replaceScreens(projectId, normalized);
  repository.updateProject(projectId, { status: "reviewing" });
  repository.updateTask(taskId, {
    status: "succeeded",
    progress: 100,
    outputSummary: `已生成 ${savedScreens.length} 个详情页分屏`,
  });
  return savedScreens;
}

async function executeScreenImageJob({ repository, modelGateway, fileCenter, taskId, projectId, screenId }) {
  const project = repository.requireProject(projectId);
  const screen = repository.requireScreen(projectId, screenId);
  const targetImageRatio = normalizeTargetImageRatio(project.targetImageRatio);
  const imageSize = imageSizeForRatio(targetImageRatio);
  repository.updateTask(taskId, {
    status: "running",
    progress: 18,
    outputSummary: `正在生成第 ${screen.screenNo} 屏最终生图提示词`,
  });

  const sourceFileIds = [...new Set([...project.productMaterialFileIds, ...screen.sourceFileIds, ...project.referenceFileIds])];
  const fallbackPrompt = fallbackScreenImagePrompt({ project, screen, targetImageRatio, imageSize });
  let finalImagePrompt = fallbackPrompt;
  let promptModelSummary = "";
  try {
    const promptResult = await modelGateway.chat({
      module: "content-factory/detail-page",
      purpose: "screen_image_prompt_generation",
      tenantId: project.tenantId,
      taskId,
      prompt: buildScreenImagePromptInput({ project, screen, targetImageRatio, imageSize }),
      sourceFileIds,
      maxTokens: 1600,
      temperature: 0.35,
    });
    finalImagePrompt = cleanFinalImagePrompt(promptResult?.text) || fallbackPrompt;
    promptModelSummary = promptResult?.modelName ? `，提示词模型：${promptResult.modelName}` : "";
    repository.updateTask(taskId, {
      status: "pending",
      progress: 42,
      outputSummary: `第 ${screen.screenNo} 屏最终生图提示词已生成，等待图片模型并发名额${promptModelSummary}`,
    });
  } catch (error) {
    repository.updateTask(taskId, {
      status: "pending",
      progress: 38,
      outputSummary: `第 ${screen.screenNo} 屏提示词模型暂不可用，已使用兜底提示词进入图片队列`,
    });
  }

  const imageResult = await modelGateway.generateImage({
    module: "content-factory/detail-page",
    purpose: "screen_image_generation",
    tenantId: project.tenantId,
    taskId,
    ratio: targetImageRatio,
    width: imageSize.width,
    height: imageSize.height,
    prompt: finalImagePrompt,
    sourceFileIds,
    onQueue: () => repository.updateTask(taskId, {
      status: "pending",
      progress: 48,
      outputSummary: `第 ${screen.screenNo} 屏已进入图片模型队列，等待并发名额`,
    }),
    onStart: () => repository.updateTask(taskId, {
      status: "running",
      progress: 62,
      outputSummary: `第 ${screen.screenNo} 屏图片模型正在生成${promptModelSummary}`,
    }),
  });

  const file = await fileCenter.saveGeneratedFile({
    module: "content-factory/detail-page",
    purpose: "generated_screen",
    tenantId: project.tenantId,
    taskId,
    screenNo: screen.screenNo,
    title: screen.title,
    prompt: finalImagePrompt,
    originalName: `detail-page-screen-${screen.screenNo}-${targetImageRatio.replace(":", "x")}.png`,
    source: imageResult,
  });

  const updated = repository.updateScreen(projectId, screenId, {
    imageFileId: file.id,
    reviewStatus: "reviewing",
  });
  repository.updateTask(taskId, {
    status: "succeeded",
    progress: 100,
    outputSummary: `已生成第 ${screen.screenNo} 屏图片（${targetImageRatio}）`,
  });
  return updated;
}

module.exports = {
  executeStructureJob,
  executeScreenImageJob,
};
