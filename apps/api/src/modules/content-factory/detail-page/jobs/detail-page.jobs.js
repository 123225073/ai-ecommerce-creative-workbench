const { findCopyRiskNotes, SCREEN_ROLES } = require("../dto/detail-page.dto.js");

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
      visualPrompt: `详情页第 ${index + 1} 屏，主题 ${role}，商品主体清晰，版式干净，文案短句可读。`,
      sourceFileIds: project.productMaterialFileIds,
      reviewStatus: "reviewing",
      riskNotes: [],
    };
  });
}

async function executeStructureJob({ repository, modelGateway, taskId, projectId }) {
  const project = repository.requireProject(projectId);
  repository.updateTask(taskId, { status: "running", progress: 20 });

  const prompt = [
    "你是电商详情页策划，只能基于用户填写的卖点、参数和上传资料生成内容。",
    "请输出 3 到 5 个分屏，每屏包含 role、title、bodyCopy、visualPrompt。",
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
  repository.updateTask(taskId, { status: "running", progress: 20 });

  let imageResult;
  let usedFallback = false;
  try {
    imageResult = await modelGateway.generateImage({
      module: "content-factory/detail-page",
      purpose: "screen_image_generation",
      tenantId: project.tenantId,
      taskId,
      prompt: [
        `商品：${project.productName}`,
        `分屏标题：${screen.title}`,
        `分屏文案：${screen.bodyCopy}`,
        `视觉要求：${screen.visualPrompt}`,
        "要求：商品外观真实，文字少而清晰，不夸大功效，不添加无授权标识。",
      ].join("\n"),
      sourceFileIds: [...project.referenceFileIds, ...project.productMaterialFileIds, ...screen.sourceFileIds],
    });
  } catch (error) {
    usedFallback = true;
    imageResult = {
      fallback: true,
      errorMessage: error instanceof Error ? error.message : "图片模型暂不可用。",
      prompt: screen.visualPrompt,
    };
  }

  const file = await fileCenter.saveGeneratedFile({
    module: "content-factory/detail-page",
    purpose: "generated_screen",
    tenantId: project.tenantId,
    taskId,
    source: imageResult,
  });

  const updated = repository.updateScreen(projectId, screenId, {
    imageFileId: file.id,
    reviewStatus: "reviewing",
  });
  repository.updateTask(taskId, {
    status: "succeeded",
    progress: 100,
    outputSummary: usedFallback ? `已创建第 ${screen.screenNo} 屏占位图片记录` : `已生成第 ${screen.screenNo} 屏图片`,
  });
  return updated;
}

module.exports = {
  executeStructureJob,
  executeScreenImageJob,
};
