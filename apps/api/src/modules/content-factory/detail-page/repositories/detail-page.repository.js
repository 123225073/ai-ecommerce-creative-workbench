const { existsSync, readFileSync, writeFileSync, mkdirSync } = require("node:fs");
const path = require("node:path");

function nowIso() {
  return new Date().toISOString();
}

function uid(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function findWorkspaceRoot() {
  let current = __dirname;
  for (let index = 0; index < 12; index += 1) {
    if (existsSync(path.join(current, "pnpm-lock.yaml"))) return current;
    const packagePath = path.join(current, "package.json");
    if (existsSync(packagePath)) {
      try {
        const pkg = JSON.parse(readFileSync(packagePath, "utf8"));
        if (pkg.name === "ai-ecommerce-creative-workbench") return current;
      } catch {
        // Continue walking up.
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return process.cwd();
}

function emptyStore() {
  return {
    projects: [],
    screens: [],
    tasks: [],
    exports: [],
    files: [],
  };
}

class DetailPageRepository {
  constructor(options = {}) {
    const workspaceRoot = findWorkspaceRoot();
    this.storePath = options.storePath || path.join(workspaceRoot, "storage", "detail-page", "detail-page-store.json");
    this.projects = new Map();
    this.screens = new Map();
    this.tasks = new Map();
    this.exports = new Map();
    this.files = new Map();
    this.loadStore();
  }

  loadStore() {
    mkdirSync(path.dirname(this.storePath), { recursive: true });
    if (!existsSync(this.storePath)) {
      this.saveStore();
      return;
    }
    try {
      const store = JSON.parse(readFileSync(this.storePath, "utf8"));
      this.projects = new Map((store.projects || []).map((item) => [item.id, item]));
      this.screens = new Map((store.screens || []).map((item) => [item.id, item]));
      this.tasks = new Map((store.tasks || []).map((item) => [item.id, item]));
      this.exports = new Map((store.exports || []).map((item) => [item.id, item]));
      this.files = new Map((store.files || []).map((item) => [item.fileId || item.id, item]));
    } catch {
      this.projects = new Map();
      this.screens = new Map();
      this.tasks = new Map();
      this.exports = new Map();
      this.files = new Map();
      this.saveStore();
    }
  }

  saveStore() {
    mkdirSync(path.dirname(this.storePath), { recursive: true });
    writeFileSync(this.storePath, JSON.stringify({
      projects: [...this.projects.values()],
      screens: [...this.screens.values()],
      tasks: [...this.tasks.values()],
      exports: [...this.exports.values()],
      files: [...this.files.values()],
    }, null, 2), "utf8");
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
      targetImageRatio: input.targetImageRatio || "3:4",
      status: "draft",
      createdBy: input.createdBy,
      updatedBy: input.createdBy,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.projects.set(project.id, project);
    this.saveStore();
    return project;
  }

  getProject(projectId) {
    return this.projects.get(projectId);
  }

  updateProject(projectId, patch) {
    const project = this.requireProject(projectId);
    const updated = { ...project, ...patch, updatedAt: nowIso() };
    this.projects.set(projectId, updated);
    this.saveStore();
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
    this.saveStore();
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
    this.saveStore();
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
    this.saveStore();
    return task;
  }

  updateTask(taskId, patch) {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error("详情页任务不存在。");
    const updated = { ...task, ...patch, updatedAt: nowIso() };
    this.tasks.set(taskId, updated);
    this.saveStore();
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
    this.saveStore();
    return row;
  }

  addFile(file) {
    this.files.set(file.fileId || file.id, file);
    this.saveStore();
    return file;
  }

  findFile(fileId) {
    return this.files.get(fileId) || null;
  }

  listGeneratedImageHistory(projectId) {
    const screens = this.listScreens(projectId);
    const tasks = this.listTasks(projectId);
    const screenById = new Map(screens.map((screen) => [screen.id, screen]));
    const screenByNo = new Map(screens.map((screen) => [screen.screenNo, screen]));
    const taskById = new Map(tasks.map((task) => [task.id, task]));
    return [...this.files.values()]
      .filter((file) => file?.purpose === "generated_screen")
      .map((file) => {
        const metadata = file.metadataJson || {};
        const task = taskById.get(file.taskId);
        const screen = task?.screenId ? screenById.get(task.screenId) : screenByNo.get(Number(metadata.screenNo || 0));
        if (!screen || screen.projectId !== projectId) return null;
        return {
          id: file.fileId || file.id,
          fileId: file.fileId || file.id,
          screenId: screen.id,
          screenNo: screen.screenNo,
          title: file.title || screen.title,
          prompt: metadata.prompt || "",
          modelName: metadata.modelName || "",
          modelConfigId: metadata.modelConfigId || "",
          taskId: file.taskId || "",
          isCurrent: Boolean(screen.imageFileId && screen.imageFileId === (file.fileId || file.id)),
          previewUrl: file.previewUrl || `/api/v1/files/${file.fileId || file.id}/preview`,
          downloadUrl: file.downloadUrl || `/api/v1/files/${file.fileId || file.id}/download`,
          createdAt: file.createdAt,
        };
      })
      .filter(Boolean)
      .sort((left, right) => String(right.createdAt || "").localeCompare(String(left.createdAt || "")));
  }
}

module.exports = {
  DetailPageRepository,
};
