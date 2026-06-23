function nowIso() {
  return new Date().toISOString();
}

function uid(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

class AdvancedVideoRepository {
  constructor() {
    this.projects = new Map();
    this.referenceAnalyses = new Map();
    this.hotspotAnalyses = new Map();
    this.seriesPlans = new Map();
    this.episodes = new Map();
    this.tasks = new Map();
  }

  createProject(input) {
    const timestamp = nowIso();
    const project = {
      id: uid("av_proj"),
      tenantId: input.tenantId,
      productName: input.productName,
      status: "draft",
      sellingPoints: input.sellingPoints,
      targetAudience: input.targetAudience,
      forbiddenClaims: input.forbiddenClaims,
      referenceFileIds: input.referenceFileIds,
      referenceNotes: input.referenceNotes,
      hotspotKeywords: input.hotspotKeywords,
      seriesGoal: input.seriesGoal,
      createdBy: input.createdBy,
      updatedBy: input.createdBy,
      createdAt: timestamp,
      updatedAt: timestamp,
      errorMessage: "",
    };
    this.projects.set(project.id, project);
    return project;
  }

  listProjects({ page = 1, pageSize = 20 } = {}) {
    const rows = [...this.projects.values()]
      .sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)));
    const start = (page - 1) * pageSize;
    return {
      items: rows.slice(start, start + pageSize),
      pagination: { page, pageSize, total: rows.length },
    };
  }

  getProject(projectId) {
    return this.projects.get(projectId);
  }

  requireProject(projectId) {
    const project = this.getProject(projectId);
    if (!project) throw new Error("短视频进阶项目不存在。");
    return project;
  }

  updateProject(projectId, patch) {
    const project = this.requireProject(projectId);
    const updated = { ...project, ...patch, updatedAt: nowIso() };
    this.projects.set(projectId, updated);
    return updated;
  }

  upsertReferenceAnalysis(projectId, input) {
    const timestamp = nowIso();
    const previous = this.referenceAnalyses.get(projectId);
    const row = {
      id: previous?.id || uid("av_ref"),
      tenantId: input.tenantId,
      projectId,
      structure: input.structure || [],
      inspirationPoints: input.inspirationPoints || [],
      riskNotes: input.riskNotes || [],
      createdAt: previous?.createdAt || timestamp,
      updatedAt: timestamp,
    };
    this.referenceAnalyses.set(projectId, row);
    return row;
  }

  getReferenceAnalysis(projectId) {
    return this.referenceAnalyses.get(projectId) || null;
  }

  upsertHotspotAnalysis(projectId, input) {
    const timestamp = nowIso();
    const previous = this.hotspotAnalyses.get(projectId);
    const row = {
      id: previous?.id || uid("av_hotspot"),
      tenantId: input.tenantId,
      projectId,
      keywordScores: input.keywordScores || [],
      contentAngles: input.contentAngles || [],
      rejectedKeywords: input.rejectedKeywords || [],
      riskNotes: input.riskNotes || [],
      createdAt: previous?.createdAt || timestamp,
      updatedAt: timestamp,
    };
    this.hotspotAnalyses.set(projectId, row);
    return row;
  }

  getHotspotAnalysis(projectId) {
    return this.hotspotAnalyses.get(projectId) || null;
  }

  replaceSeriesPlans(projectId, rows) {
    for (const [planId, plan] of this.seriesPlans.entries()) {
      if (plan.projectId === projectId) this.seriesPlans.delete(planId);
    }
    for (const [episodeId, episode] of this.episodes.entries()) {
      if (episode.projectId === projectId) this.episodes.delete(episodeId);
    }
    const timestamp = nowIso();
    const plans = rows.map((row) => ({
      id: uid("av_series"),
      tenantId: row.tenantId,
      projectId,
      title: row.title,
      strategy: row.strategy,
      targetAudience: row.targetAudience,
      riskLevel: row.riskLevel || "medium",
      riskNotes: row.riskNotes || [],
      schedule: row.schedule || [],
      createdAt: timestamp,
      updatedAt: timestamp,
    }));
    plans.forEach((plan) => this.seriesPlans.set(plan.id, plan));
    const episodes = [];
    for (const plan of plans) {
      const items = Array.isArray(plan.schedule) && plan.schedule.length ? plan.schedule : [{ title: plan.title }];
      items.slice(0, 3).forEach((item, index) => {
        const episode = {
          id: uid("av_episode"),
          tenantId: plan.tenantId,
          projectId,
          seriesPlanId: plan.id,
          episodeNo: episodes.length + 1,
          title: item.title || item.topic || `${plan.title} 第 ${index + 1} 条`,
          script: {},
          storyboard: {},
          assetRequirements: item.assetRequirements || ["商品图", "真实使用场景素材"],
          riskNotes: plan.riskNotes || [],
          basicVideoProjectId: "",
          status: "draft",
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        this.episodes.set(episode.id, episode);
        episodes.push(episode);
      });
    }
    return { plans, episodes };
  }

  listSeriesPlans(projectId) {
    return [...this.seriesPlans.values()].filter((plan) => plan.projectId === projectId);
  }

  listEpisodes(projectId) {
    return [...this.episodes.values()]
      .filter((episode) => episode.projectId === projectId)
      .sort((left, right) => left.episodeNo - right.episodeNo);
  }

  requireEpisode(projectId, episodeId) {
    const episode = this.episodes.get(episodeId);
    if (!episode || episode.projectId !== projectId) throw new Error("短视频单条主题不存在。");
    return episode;
  }

  updateEpisode(projectId, episodeId, patch) {
    const episode = this.requireEpisode(projectId, episodeId);
    const updated = { ...episode, ...patch, updatedAt: nowIso() };
    this.episodes.set(episodeId, updated);
    return updated;
  }

  createTask(input) {
    const timestamp = nowIso();
    const task = {
      id: uid("av_task"),
      tenantId: input.tenantId,
      projectId: input.projectId,
      episodeId: input.episodeId,
      jobId: input.jobId || uid("job_av"),
      type: input.type,
      status: "pending",
      progress: 0,
      inputSummary: input.inputSummary || "",
      outputSummary: "",
      errorMessage: "",
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.tasks.set(task.id, task);
    return task;
  }

  requireTask(taskId) {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error("短视频进阶任务不存在。");
    return task;
  }

  updateTask(taskId, patch) {
    const task = this.requireTask(taskId);
    const updated = { ...task, ...patch, updatedAt: nowIso() };
    this.tasks.set(taskId, updated);
    return updated;
  }

  listTasks(projectId) {
    return [...this.tasks.values()].filter((task) => task.projectId === projectId);
  }
}

module.exports = {
  AdvancedVideoRepository,
};
