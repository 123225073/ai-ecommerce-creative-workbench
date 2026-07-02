function nowIso() {
  return new Date().toISOString();
}

function uid(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

class ImageTranslationRepository {
  constructor() {
    this.projects = new Map();
    this.regions = new Map();
    this.tasks = new Map();
    this.outputs = new Map();
    this.files = new Map();
  }

  createProject(input) {
    const timestamp = nowIso();
    const project = {
      id: uid("it_proj"),
      tenantId: input.tenantId,
      sourceFileId: input.sourceFileId,
      sourceLanguage: input.sourceLanguage || "auto",
      targetLanguage: input.targetLanguage || "en",
      preserveLayout: input.preserveLayout !== false,
      status: "draft",
      outputFileId: "",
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
    if (!project) throw new Error("图片翻译项目不存在。");
    return project;
  }

  updateProject(projectId, patch) {
    const project = this.requireProject(projectId);
    const updated = { ...project, ...patch, updatedAt: nowIso() };
    this.projects.set(projectId, updated);
    return updated;
  }

  replaceRegions(projectId, rows) {
    for (const [regionId, region] of this.regions.entries()) {
      if (region.projectId === projectId) this.regions.delete(regionId);
    }
    const timestamp = nowIso();
    const regions = rows.map((row) => ({
      id: uid("it_region"),
      tenantId: row.tenantId,
      projectId,
      sourceText: row.sourceText || "",
      translatedText: row.translatedText || "",
      confidence: row.confidence ?? 0.88,
      x: row.x ?? 12,
      y: row.y ?? 12,
      width: row.width ?? 42,
      height: row.height ?? 12,
      fontSize: row.fontSize ?? 24,
      color: row.color || "#12312b",
      align: row.align || "center",
      enabled: row.enabled !== false,
      reviewStatus: row.reviewStatus || (row.confidence < 0.8 ? "needs_check" : "draft"),
      riskNotes: row.riskNotes || [],
      createdAt: timestamp,
      updatedAt: timestamp,
    }));
    regions.forEach((region) => this.regions.set(region.id, region));
    return regions;
  }

  listRegions(projectId) {
    return [...this.regions.values()].filter((region) => region.projectId === projectId);
  }

  createRegion(projectId, row) {
    const timestamp = nowIso();
    const region = {
      id: uid("it_region"),
      tenantId: row.tenantId,
      projectId,
      sourceText: row.sourceText || "",
      translatedText: row.translatedText || "",
      confidence: row.confidence ?? 1,
      x: row.x ?? 10,
      y: row.y ?? 8,
      width: row.width ?? 38,
      height: row.height ?? 18,
      fontSize: row.fontSize ?? 42,
      color: row.color || "#fff7d6",
      align: row.align || "center",
      enabled: row.enabled !== false,
      reviewStatus: row.reviewStatus || "needs_check",
      riskNotes: row.riskNotes || [],
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.regions.set(region.id, region);
    return region;
  }

  requireRegion(projectId, regionId) {
    const region = this.regions.get(regionId);
    if (!region || region.projectId !== projectId) throw new Error("图片翻译文字区域不存在。");
    return region;
  }

  updateRegion(projectId, regionId, patch) {
    const region = this.requireRegion(projectId, regionId);
    const updated = { ...region, ...patch, updatedAt: nowIso() };
    this.regions.set(regionId, updated);
    return updated;
  }

  createTask(input) {
    const timestamp = nowIso();
    const task = {
      id: uid("it_task"),
      tenantId: input.tenantId,
      projectId: input.projectId,
      jobId: input.jobId || uid("job_it"),
      type: input.type,
      status: "pending",
      progress: 0,
      inputSummary: input.inputSummary || "",
      outputSummary: "",
      errorMessage: "",
      metadata: input.metadata || {},
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.tasks.set(task.id, task);
    return task;
  }

  updateTask(taskId, patch) {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error("图片翻译任务不存在。");
    const updated = { ...task, ...patch, updatedAt: nowIso() };
    this.tasks.set(taskId, updated);
    return updated;
  }

  requireTask(taskId) {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error("图片翻译任务不存在。");
    return task;
  }

  listTasks(projectId) {
    return [...this.tasks.values()].filter((task) => task.projectId === projectId);
  }

  addFile(file) {
    this.files.set(file.fileId, file);
    return file;
  }

  findFile(fileId) {
    return this.files.get(fileId) || null;
  }

  createOutput(input) {
    const timestamp = nowIso();
    const output = {
      id: uid("it_output"),
      tenantId: input.tenantId,
      projectId: input.projectId,
      fileId: input.fileId,
      versionNo: this.listOutputs(input.projectId).length + 1,
      previewUrl: `/api/v1/files/${input.fileId}/preview`,
      downloadUrl: `/api/v1/files/${input.fileId}/download`,
      renderSettings: input.renderSettings || {},
      createdBy: input.createdBy,
      createdAt: timestamp,
    };
    this.outputs.set(output.id, output);
    return output;
  }

  listOutputs(projectId) {
    return [...this.outputs.values()].filter((output) => output.projectId === projectId);
  }
}

module.exports = {
  ImageTranslationRepository,
};
