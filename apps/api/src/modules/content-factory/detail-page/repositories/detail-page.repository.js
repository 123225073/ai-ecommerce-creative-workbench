function nowIso() {
  return new Date().toISOString();
}

function uid(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

class DetailPageRepository {
  constructor() {
    this.projects = new Map();
    this.screens = new Map();
    this.tasks = new Map();
    this.exports = new Map();
  }

  createProject(input) {
    const timestamp = nowIso();
    const project = {
      id: uid("dp_proj"),
      tenantId: input.tenantId,
      productName: input.productName,
      category: input.category,
      sellingPoints: input.sellingPoints,
      parameters: input.parameters,
      designRequirement: input.designRequirement,
      referenceFileIds: input.referenceFileIds,
      productMaterialFileIds: input.productMaterialFileIds,
      targetScreenCount: input.targetScreenCount,
      status: "draft",
      createdBy: input.createdBy,
      updatedBy: input.createdBy,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.projects.set(project.id, project);
    return project;
  }

  getProject(projectId) {
    return this.projects.get(projectId);
  }

  updateProject(projectId, patch) {
    const project = this.requireProject(projectId);
    const updated = { ...project, ...patch, updatedAt: nowIso() };
    this.projects.set(projectId, updated);
    return updated;
  }

  requireProject(projectId) {
    const project = this.getProject(projectId);
    if (!project) throw new Error("详情页项目不存在。");
    return project;
  }

  replaceScreens(projectId, rows) {
    for (const [screenId, screen] of this.screens.entries()) {
      if (screen.projectId === projectId) this.screens.delete(screenId);
    }
    const timestamp = nowIso();
    const screens = rows.map((row, index) => ({
      id: uid("dp_screen"),
      tenantId: row.tenantId,
      projectId,
      screenNo: index + 1,
      role: row.role,
      title: row.title,
      bodyCopy: row.bodyCopy,
      visualPrompt: row.visualPrompt,
      sourceFileIds: row.sourceFileIds || [],
      imageFileId: row.imageFileId,
      reviewStatus: row.reviewStatus || "reviewing",
      riskNotes: row.riskNotes || [],
      createdAt: timestamp,
      updatedAt: timestamp,
    }));
    screens.forEach((screen) => this.screens.set(screen.id, screen));
    return screens;
  }

  listScreens(projectId) {
    return [...this.screens.values()]
      .filter((screen) => screen.projectId === projectId)
      .sort((left, right) => left.screenNo - right.screenNo);
  }

  requireScreen(projectId, screenId) {
    const screen = this.screens.get(screenId);
    if (!screen || screen.projectId !== projectId) throw new Error("详情页分屏不存在。");
    return screen;
  }

  updateScreen(projectId, screenId, patch) {
    const screen = this.requireScreen(projectId, screenId);
    const updated = { ...screen, ...patch, updatedAt: nowIso() };
    this.screens.set(screenId, updated);
    return updated;
  }

  createTask(input) {
    const timestamp = nowIso();
    const task = {
      id: uid("dp_task"),
      tenantId: input.tenantId,
      projectId: input.projectId,
      screenId: input.screenId,
      jobId: input.jobId,
      type: input.type,
      status: "pending",
      progress: 0,
      inputSummary: input.inputSummary,
      outputSummary: "",
      errorMessage: "",
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.tasks.set(task.id, task);
    return task;
  }

  updateTask(taskId, patch) {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error("详情页任务不存在。");
    const updated = { ...task, ...patch, updatedAt: nowIso() };
    this.tasks.set(taskId, updated);
    return updated;
  }

  listTasks(projectId) {
    return [...this.tasks.values()].filter((task) => task.projectId === projectId);
  }

  createExport(input) {
    const timestamp = nowIso();
    const row = {
      id: uid("dp_export"),
      tenantId: input.tenantId,
      projectId: input.projectId,
      jobId: input.jobId,
      exportType: "screen_images_zip",
      fileId: input.fileId || "",
      status: input.status || "pending",
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.exports.set(row.id, row);
    return row;
  }
}

module.exports = {
  DetailPageRepository,
};
