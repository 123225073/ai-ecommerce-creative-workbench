function nowIso() {
  return new Date().toISOString();
}

function uid(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

class BasicVideoRepository {
  constructor() {
    this.projects = new Map();
    this.scripts = new Map();
    this.shots = new Map();
    this.tasks = new Map();
    this.assets = new Map();
  }

  createProject(input) {
    const timestamp = nowIso();
    const project = {
      id: uid("bv_proj"),
      tenantId: input.tenantId,
      productName: input.productName,
      sellingPoints: input.sellingPoints,
      designRequirement: input.designRequirement,
      sourceFileIds: input.sourceFileIds,
      targetRatio: input.targetRatio,
      targetDurationSeconds: input.targetDurationSeconds,
      targetPlatform: input.targetPlatform,
      videoType: input.videoType,
      status: "draft",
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
    if (!project) throw new Error("短视频项目不存在。");
    return project;
  }

  updateProject(projectId, patch) {
    const project = this.requireProject(projectId);
    const updated = { ...project, ...patch, updatedAt: nowIso() };
    this.projects.set(projectId, updated);
    return updated;
  }

  attachAssetsToProject(projectId, fileIds = []) {
    const project = this.requireProject(projectId);
    const timestamp = nowIso();
    for (const fileId of fileIds) {
      const asset = this.assets.get(fileId);
      if (asset && (!asset.projectId || asset.projectId === projectId)) {
        this.assets.set(fileId, { ...asset, tenantId: asset.tenantId || project.tenantId, projectId, updatedAt: timestamp });
      }
    }
  }

  upsertScript(projectId, input) {
    const timestamp = nowIso();
    const previous = this.scripts.get(projectId);
    const script = {
      id: previous?.id || uid("bv_script"),
      tenantId: input.tenantId,
      projectId,
      hook: input.hook,
      body: input.body,
      cta: input.cta,
      subtitles: input.subtitles || [],
      voiceoverText: input.voiceoverText || "",
      riskNotes: input.riskNotes || [],
      createdAt: previous?.createdAt || timestamp,
      updatedAt: timestamp,
    };
    this.scripts.set(projectId, script);
    return script;
  }

  getScript(projectId) {
    return this.scripts.get(projectId) || null;
  }

  replaceShots(projectId, rows) {
    for (const [shotId, shot] of this.shots.entries()) {
      if (shot.projectId === projectId) this.shots.delete(shotId);
    }
    const timestamp = nowIso();
    const shots = rows.map((row, index) => ({
      id: uid("bv_shot"),
      tenantId: row.tenantId,
      projectId,
      shotNo: index + 1,
      durationSeconds: row.durationSeconds,
      visualPrompt: row.visualPrompt,
      subtitleText: row.subtitleText,
      sourceFileIds: row.sourceFileIds || [],
      status: row.status || "pending",
      enabled: row.enabled !== false,
      riskNotes: row.riskNotes || [],
      createdAt: timestamp,
      updatedAt: timestamp,
    }));
    shots.forEach((shot) => this.shots.set(shot.id, shot));
    return shots;
  }

  listShots(projectId) {
    return [...this.shots.values()]
      .filter((shot) => shot.projectId === projectId)
      .sort((left, right) => left.shotNo - right.shotNo);
  }

  requireShot(projectId, shotId) {
    const shot = this.shots.get(shotId);
    if (!shot || shot.projectId !== projectId) throw new Error("短视频镜头不存在。");
    return shot;
  }

  updateShot(projectId, shotId, patch) {
    const shot = this.requireShot(projectId, shotId);
    const updated = { ...shot, ...patch, updatedAt: nowIso() };
    this.shots.set(shotId, updated);
    return updated;
  }

  createTask(input) {
    const timestamp = nowIso();
    const task = {
      id: uid("bv_task"),
      tenantId: input.tenantId,
      projectId: input.projectId,
      jobId: input.jobId || uid("job_bv"),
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
    if (!task) throw new Error("短视频任务不存在。");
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

  addAsset(asset) {
    this.assets.set(asset.fileId, asset);
    return asset;
  }

  findFile(fileId) {
    return this.assets.get(fileId) || null;
  }

  listAssets(projectId) {
    return [...this.assets.values()].filter((asset) => asset.projectId === projectId);
  }
}

module.exports = {
  BasicVideoRepository,
};
