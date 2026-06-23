const MODULE_NAME = "content-factory/advanced-video";

function normalizeStringArray(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 20);
  return String(value || "")
    .split(/[,\n，；;]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function validateProjectInput(rawInput) {
  const productName = String(rawInput?.productName || "").trim();
  if (!productName) throw new Error("请填写商品名称。");
  const sellingPoints = normalizeStringArray(rawInput?.sellingPoints);
  if (!sellingPoints.length) throw new Error("请至少填写 1 个商品卖点。");
  return {
    tenantId: rawInput.tenantId,
    productName,
    sellingPoints,
    targetAudience: String(rawInput?.targetAudience || "有换季护理、家居清洁需求的人群").trim(),
    forbiddenClaims: normalizeStringArray(rawInput?.forbiddenClaims || ["100%", "永久", "最强", "官方认证"]),
    referenceFileIds: normalizeStringArray(rawInput?.referenceFileIds),
    referenceNotes: String(rawInput?.referenceNotes || "").trim(),
    hotspotKeywords: normalizeStringArray(rawInput?.hotspotKeywords || ["家居好物", "换季衣物护理"]),
    seriesGoal: String(rawInput?.seriesGoal || "种草转化").trim(),
    createdBy: rawInput.createdBy,
  };
}

function detectRiskNotes(text, forbiddenClaims = []) {
  const value = String(text || "");
  const notes = [];
  const forbidden = forbiddenClaims.filter((claim) => claim && value.includes(claim));
  if (forbidden.length) notes.push(`包含禁用表达：${forbidden.join("、")}。`);
  if (/100%|绝对|第一|最|永久|根治|无副作用/i.test(value)) notes.push("含绝对化或功效类表达，发布前必须人工修改。");
  if (/官方|授权|认证|FDA|CE|RoHS|质保|保修/i.test(value)) notes.push("认证、授权或质保信息需核对来源。");
  if (/同款|复刻|搬运|照抄|一比一|模仿爆款/i.test(value)) notes.push("疑似复刻或搬运表达，需改为原创结构。");
  return [...new Set(notes)];
}

function parseJsonObject(text) {
  const cleaned = String(text || "")
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const candidates = [
    cleaned,
    cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1),
  ].filter((item) => item && item.length > 1);
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Fall back below.
    }
  }
  return null;
}

async function chatWithShortTimeout(modelGateway, input) {
  if (!modelGateway?.chat) return null;
  const chatPromise = modelGateway.chat(input).catch(() => null);
  const timeoutPromise = new Promise((resolve) => {
    setTimeout(() => resolve(null), 6000);
  });
  return Promise.race([chatPromise, timeoutPromise]);
}

function fallbackReferenceAnalysis(project) {
  const note = project.referenceNotes || "参考内容只做结构借鉴，不复制具体表达。";
  return {
    tenantId: project.tenantId,
    structure: [
      "开场 3 秒提出真实使用痛点",
      "中段用场景演示商品卖点",
      "结尾做轻量行动引导",
    ],
    inspirationPoints: [
      "节奏可以借鉴：痛点 -> 演示 -> 总结",
      "镜头类型可以借鉴：全景、近景、使用前后对比",
      "文案必须重新原创，不能照搬参考视频台词",
    ],
    riskNotes: [
      "参考视频只用于结构分析，不复制台词、音乐、人物、镜头和无授权素材。",
      ...detectRiskNotes(note, project.forbiddenClaims),
    ],
  };
}

function keywordScore(project, keyword) {
  const text = `${project.productName} ${project.sellingPoints.join(" ")} ${project.targetAudience}`.toLowerCase();
  const normalized = String(keyword || "").toLowerCase();
  if (!normalized) return 0;
  if (text.includes(normalized)) return 92;
  if (/家居|换季|护理|清洁|好物|收纳/.test(normalized)) return 78;
  return 48;
}

function fallbackHotspotAnalysis(project) {
  const keywordScores = project.hotspotKeywords.map((keyword) => {
    const score = keywordScore(project, keyword);
    return {
      keyword,
      score,
      reason: score >= 70 ? "与商品卖点或使用场景有明显关联。" : "和商品真实卖点关联较弱，不建议强蹭。",
    };
  });
  return {
    tenantId: project.tenantId,
    keywordScores,
    contentAngles: keywordScores
      .filter((row) => row.score >= 70)
      .map((row) => `${row.keyword}：围绕 ${project.sellingPoints[0]} 做真实场景演示。`),
    rejectedKeywords: keywordScores.filter((row) => row.score < 70).map((row) => row.keyword),
    riskNotes: keywordScores.some((row) => row.score < 70) ? ["低相关热点不建议使用，避免流量误导和违规。"] : [],
  };
}

function fallbackSeriesPlans(project, referenceAnalysis, hotspotAnalysis) {
  const topKeyword = hotspotAnalysis?.keywordScores?.find((row) => row.score >= 70)?.keyword || project.hotspotKeywords[0] || "真实场景";
  const baseRisk = [
    ...detectRiskNotes(`${project.productName}\n${project.sellingPoints.join("\n")}`, project.forbiddenClaims),
    ...(referenceAnalysis?.riskNotes || []),
    ...(hotspotAnalysis?.riskNotes || []),
  ];
  return [
    {
      tenantId: project.tenantId,
      title: "痛点解决系列",
      strategy: `围绕 ${project.targetAudience} 的真实痛点，用商品卖点做连续讲解。`,
      targetAudience: project.targetAudience,
      riskLevel: baseRisk.length ? "medium" : "low",
      riskNotes: baseRisk,
      schedule: [
        { title: `${project.sellingPoints[0]} 痛点短视频`, assetRequirements: ["商品整体图", "使用前场景"] },
        { title: `${project.sellingPoints[1] || project.sellingPoints[0]} 场景演示`, assetRequirements: ["近景素材", "使用过程素材"] },
        { title: "购买前要看的真实参数", assetRequirements: ["参数截图", "产品细节图"] },
      ],
    },
    {
      tenantId: project.tenantId,
      title: "场景种草系列",
      strategy: `把 ${topKeyword} 和商品真实使用场景连接，不蹭无关热点。`,
      targetAudience: project.targetAudience,
      riskLevel: "medium",
      riskNotes: baseRisk,
      schedule: [
        { title: `${topKeyword} 场景开箱`, assetRequirements: ["场景图", "商品开箱素材"] },
        { title: `${topKeyword} 使用演示`, assetRequirements: ["使用视频片段", "近景图"] },
        { title: `${topKeyword} 细节总结`, assetRequirements: ["细节图", "封面图"] },
      ],
    },
  ];
}

function fallbackEpisodeScript(project, episode) {
  const firstPoint = project.sellingPoints[0] || "真实卖点";
  return {
    script: {
      hook: `${episode.title}，先讲真实使用场景。`,
      body: `围绕 ${firstPoint} 做 15 秒短视频，展示痛点、演示过程和结果，不添加无来源承诺。`,
      cta: "查看商品详情，按实际需求选择。",
    },
    storyboard: {
      shots: [
        { durationSeconds: 3, subtitleText: episode.title, visualPrompt: "开场展示使用场景和商品整体。" },
        { durationSeconds: 6, subtitleText: `${firstPoint}，真实演示。`, visualPrompt: `近景展示 ${firstPoint}，商品主体清晰。` },
        { durationSeconds: 6, subtitleText: "按需选择适合自己的版本。", visualPrompt: "结尾展示商品和卖点总结。" },
      ],
    },
    riskNotes: detectRiskNotes(`${episode.title}\n${firstPoint}`, project.forbiddenClaims),
    assetRequirements: episode.assetRequirements?.length ? episode.assetRequirements : ["商品图", "真实场景素材"],
  };
}

class AdvancedVideoService {
  constructor({ repository, modelGateway } = {}) {
    this.repository = repository;
    this.modelGateway = modelGateway;
  }

  createProject(rawInput) {
    return this.repository.createProject(validateProjectInput(rawInput));
  }

  listProjects(query = {}) {
    return this.repository.listProjects(query);
  }

  getProjectDetail(projectId) {
    const project = this.repository.requireProject(projectId);
    return {
      project,
      referenceAnalysis: this.repository.getReferenceAnalysis(projectId),
      hotspotAnalysis: this.repository.getHotspotAnalysis(projectId),
      seriesPlans: this.repository.listSeriesPlans(projectId),
      episodes: this.repository.listEpisodes(projectId),
      tasks: this.repository.listTasks(projectId),
    };
  }

  createTask(projectId, type, inputSummary, episodeId) {
    const project = this.repository.requireProject(projectId);
    const status = type === "series_plan" ? "planning" : "analyzing";
    this.repository.updateProject(projectId, { status, errorMessage: "" });
    return this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      episodeId,
      type,
      inputSummary,
    });
  }

  createReferenceAnalysisTask(projectId) {
    return this.createTask(projectId, "reference_analysis", "分析参考视频结构和不可复刻风险");
  }

  async runReferenceAnalysisTask(taskId) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    this.repository.updateTask(taskId, { status: "running", progress: 30 });
    let analysis = null;
    const result = await chatWithShortTimeout(this.modelGateway, {
      module: MODULE_NAME,
      purpose: "hotspot_analysis",
      tenantId: project.tenantId,
      taskId: task.jobId,
      systemPrompt: "你是短视频结构分析助手，只输出 JSON：{\"structure\":[],\"inspirationPoints\":[],\"riskNotes\":[]}。禁止复刻台词、镜头、音乐和人物。",
      userText: `商品：${project.productName}\n参考说明：${project.referenceNotes || "无"}\n卖点：${project.sellingPoints.join("；")}`,
    });
    const parsed = parseJsonObject(result?.text);
    if (parsed?.structure || parsed?.inspirationPoints) {
      analysis = {
        tenantId: project.tenantId,
        structure: Array.isArray(parsed.structure) ? parsed.structure.map(String).filter(Boolean) : [],
        inspirationPoints: Array.isArray(parsed.inspirationPoints) ? parsed.inspirationPoints.map(String).filter(Boolean) : [],
        riskNotes: Array.isArray(parsed.riskNotes) ? parsed.riskNotes.map(String).filter(Boolean) : [],
      };
    }
    const saved = this.repository.upsertReferenceAnalysis(project.id, analysis || fallbackReferenceAnalysis(project));
    this.repository.updateProject(project.id, { status: "draft" });
    this.repository.updateTask(taskId, { status: "succeeded", progress: 100, outputSummary: "已完成参考结构分析。" });
    return saved;
  }

  createHotspotAnalysisTask(projectId) {
    return this.createTask(projectId, "hotspot_analysis", "匹配热点词和商品真实卖点");
  }

  async runHotspotAnalysisTask(taskId) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    this.repository.updateTask(taskId, { status: "running", progress: 30 });
    let analysis = null;
    const result = await chatWithShortTimeout(this.modelGateway, {
      module: MODULE_NAME,
      purpose: "hotspot_analysis",
      tenantId: project.tenantId,
      taskId: task.jobId,
      systemPrompt: "你是电商短视频热点匹配助手，只输出 JSON：{\"keywordScores\":[{\"keyword\":\"\",\"score\":80,\"reason\":\"\"}],\"contentAngles\":[],\"rejectedKeywords\":[],\"riskNotes\":[]}。",
      userText: `商品：${project.productName}\n卖点：${project.sellingPoints.join("；")}\n人群：${project.targetAudience}\n热点：${project.hotspotKeywords.join("；")}`,
    });
    const parsed = parseJsonObject(result?.text);
    if (Array.isArray(parsed?.keywordScores) && parsed.keywordScores.length) {
      analysis = {
        tenantId: project.tenantId,
        keywordScores: parsed.keywordScores.map((row) => ({
          keyword: String(row.keyword || ""),
          score: Math.max(0, Math.min(100, Number(row.score) || 0)),
          reason: String(row.reason || ""),
        })).filter((row) => row.keyword),
        contentAngles: Array.isArray(parsed.contentAngles) ? parsed.contentAngles.map(String).filter(Boolean) : [],
        rejectedKeywords: Array.isArray(parsed.rejectedKeywords) ? parsed.rejectedKeywords.map(String).filter(Boolean) : [],
        riskNotes: Array.isArray(parsed.riskNotes) ? parsed.riskNotes.map(String).filter(Boolean) : [],
      };
      if (!analysis.keywordScores.length) analysis = null;
    }
    const saved = this.repository.upsertHotspotAnalysis(project.id, analysis || fallbackHotspotAnalysis(project));
    this.repository.updateProject(project.id, { status: "draft" });
    this.repository.updateTask(taskId, { status: "succeeded", progress: 100, outputSummary: "已完成热点匹配。" });
    return saved;
  }

  createSeriesPlanTask(projectId) {
    return this.createTask(projectId, "series_plan", "生成系列方向、视频主题和矩阵计划");
  }

  async runSeriesPlanTask(taskId) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    const referenceAnalysis = this.repository.getReferenceAnalysis(project.id) || fallbackReferenceAnalysis(project);
    const hotspotAnalysis = this.repository.getHotspotAnalysis(project.id) || fallbackHotspotAnalysis(project);
    this.repository.updateTask(taskId, { status: "running", progress: 30 });
    let plans = null;
    const result = await chatWithShortTimeout(this.modelGateway, {
      module: MODULE_NAME,
      purpose: "series_plan_generation",
      tenantId: project.tenantId,
      taskId: task.jobId,
      systemPrompt: "你是电商短视频矩阵策划。只输出 JSON：{\"seriesPlans\":[{\"title\":\"\",\"strategy\":\"\",\"targetAudience\":\"\",\"riskLevel\":\"medium\",\"riskNotes\":[],\"schedule\":[{\"title\":\"\",\"assetRequirements\":[]}]}]}。",
      userText: `商品：${project.productName}\n卖点：${project.sellingPoints.join("；")}\n热点分析：${JSON.stringify(hotspotAnalysis)}\n参考分析：${JSON.stringify(referenceAnalysis)}\n目标：${project.seriesGoal}`,
    });
    const parsed = parseJsonObject(result?.text);
    if (Array.isArray(parsed?.seriesPlans) && parsed.seriesPlans.length) {
      plans = parsed.seriesPlans.slice(0, 4).map((plan) => ({
        tenantId: project.tenantId,
        title: String(plan.title || "系列计划").trim(),
        strategy: String(plan.strategy || "").trim(),
        targetAudience: String(plan.targetAudience || project.targetAudience).trim(),
        riskLevel: ["low", "medium", "high"].includes(plan.riskLevel) ? plan.riskLevel : "medium",
        riskNotes: Array.isArray(plan.riskNotes) ? plan.riskNotes.map(String).filter(Boolean) : [],
        schedule: Array.isArray(plan.schedule) ? plan.schedule.slice(0, 4) : [],
      }));
    }
    const saved = this.repository.replaceSeriesPlans(project.id, plans?.length ? plans : fallbackSeriesPlans(project, referenceAnalysis, hotspotAnalysis));
    this.repository.updateProject(project.id, { status: "succeeded" });
    this.repository.updateTask(taskId, { status: "succeeded", progress: 100, outputSummary: `已生成 ${saved.episodes.length} 条视频主题。` });
    return saved;
  }

  createEpisodeScriptTask(projectId, episodeId) {
    const episode = this.repository.requireEpisode(projectId, episodeId);
    return this.createTask(projectId, "episode_script", `生成单条视频脚本：${episode.title}`, episodeId);
  }

  async runEpisodeScriptTask(taskId) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    const episode = this.repository.requireEpisode(project.id, task.episodeId);
    this.repository.updateTask(taskId, { status: "running", progress: 40 });
    let payload = null;
    const result = await chatWithShortTimeout(this.modelGateway, {
      module: MODULE_NAME,
      purpose: "series_plan_generation",
      tenantId: project.tenantId,
      taskId: task.jobId,
      systemPrompt: "你是电商短视频脚本策划，只输出 JSON：{\"script\":{\"hook\":\"\",\"body\":\"\",\"cta\":\"\"},\"storyboard\":{\"shots\":[{\"durationSeconds\":3,\"subtitleText\":\"\",\"visualPrompt\":\"\"}]},\"assetRequirements\":[],\"riskNotes\":[]}。",
      userText: `商品：${project.productName}\n卖点：${project.sellingPoints.join("；")}\n主题：${episode.title}\n禁用表达：${project.forbiddenClaims.join("；")}`,
    });
    const parsed = parseJsonObject(result?.text);
    if (parsed?.script || parsed?.storyboard) payload = parsed;
    const finalPayload = payload || fallbackEpisodeScript(project, episode);
    const updated = this.repository.updateEpisode(project.id, episode.id, {
      script: finalPayload.script || {},
      storyboard: finalPayload.storyboard || {},
      assetRequirements: Array.isArray(finalPayload.assetRequirements) ? finalPayload.assetRequirements.map(String).filter(Boolean) : episode.assetRequirements,
      riskNotes: [
        ...(Array.isArray(finalPayload.riskNotes) ? finalPayload.riskNotes.map(String).filter(Boolean) : []),
        ...detectRiskNotes(JSON.stringify(finalPayload), project.forbiddenClaims),
      ],
      status: "ready",
    });
    this.repository.updateProject(project.id, { status: "succeeded" });
    this.repository.updateTask(taskId, { status: "succeeded", progress: 100, outputSummary: "已生成单条视频脚本，可推送 AI-004。" });
    return updated;
  }

  markEpisodeSentToBasicVideo(projectId, episodeId, basicVideoProjectId) {
    return this.repository.updateEpisode(projectId, episodeId, {
      basicVideoProjectId,
      status: "sent_to_basic_video",
    });
  }
}

module.exports = {
  AdvancedVideoService,
};
