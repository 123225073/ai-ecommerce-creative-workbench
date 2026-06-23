const { existsSync, readFileSync } = require("node:fs");
const { mkdir, readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");

const emptyStore = () => ({ records: [], tasks: [], files: [] });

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

function mergeByKey(primary = [], secondary = [], key) {
  const seen = new Set();
  return [...primary, ...secondary].filter((item) => {
    const value = item?.[key];
    if (!value || seen.has(value)) return false;
    seen.add(value);
    return true;
  }).sort((left, right) => String(right.createdAt || right.updatedAt || "").localeCompare(String(left.createdAt || left.updatedAt || "")));
}

class MainImageRecordRepository {
  constructor(options = {}) {
    const workspaceRoot = findWorkspaceRoot();
    this.storePath = options.storePath || path.join(workspaceRoot, "storage", "main-image", "main-image-store.json");
    this.legacyStorePath = path.join(workspaceRoot, "apps", "api", "storage", "main-image", "main-image-store.json");
  }

  async ensureStore() {
    await mkdir(path.dirname(this.storePath), { recursive: true });
    try {
      await readFile(this.storePath, "utf8");
    } catch {
      await this.writeStore(emptyStore());
    }
  }

  async readStore() {
    await this.ensureStore();
    try {
      const store = JSON.parse(await readFile(this.storePath, "utf8"));
      return await this.mergeLegacyStore(store);
    } catch {
      return emptyStore();
    }
  }

  async writeStore(store) {
    await mkdir(path.dirname(this.storePath), { recursive: true });
    await writeFile(this.storePath, JSON.stringify(store, null, 2), "utf8");
  }

  async mergeLegacyStore(store) {
    if (!this.legacyStorePath || this.legacyStorePath === this.storePath || !existsSync(this.legacyStorePath)) {
      return store;
    }
    try {
      const legacy = JSON.parse(await readFile(this.legacyStorePath, "utf8"));
      const merged = {
        records: mergeByKey(store.records || [], legacy.records || [], "id"),
        tasks: mergeByKey(store.tasks || [], legacy.tasks || [], "jobId"),
        files: mergeByKey(store.files || [], legacy.files || [], "fileId"),
      };
      if (
        merged.records.length !== (store.records || []).length ||
        merged.tasks.length !== (store.tasks || []).length ||
        merged.files.length !== (store.files || []).length
      ) {
        await this.writeStore(merged);
      }
      return merged;
    } catch {
      return store;
    }
  }

  async addFile(file) {
    const store = await this.readStore();
    store.files.unshift(file);
    await this.writeStore(store);
    return file;
  }

  async findFile(fileId) {
    const store = await this.readStore();
    return store.files.find((file) => file.fileId === fileId) || null;
  }

  async createRecord(record) {
    const store = await this.readStore();
    store.records.unshift(record);
    await this.writeStore(store);
    return record;
  }

  async updateRecord(recordId, patch) {
    const store = await this.readStore();
    const record = store.records.find((item) => item.id === recordId);
    if (!record) return null;
    Object.assign(record, patch, { updatedAt: new Date().toISOString() });
    await this.writeStore(store);
    return record;
  }

  async findRecord(recordId) {
    const store = await this.readStore();
    return store.records.find((item) => item.id === recordId) || null;
  }

  async listRecords({ page = 1, pageSize = 20 } = {}) {
    const store = await this.readStore();
    const start = (page - 1) * pageSize;
    return {
      items: store.records.slice(start, start + pageSize),
      pagination: { page, pageSize, total: store.records.length },
    };
  }

  async createTask(task) {
    const store = await this.readStore();
    store.tasks.unshift(task);
    await this.writeStore(store);
    return task;
  }

  async updateTask(taskId, patch) {
    const store = await this.readStore();
    const task = store.tasks.find((item) => item.jobId === taskId);
    if (!task) return null;
    Object.assign(task, patch, { updatedAt: new Date().toISOString() });
    await this.writeStore(store);
    return task;
  }

  async findTask(taskId) {
    const store = await this.readStore();
    return store.tasks.find((item) => item.jobId === taskId) || null;
  }
}

module.exports = {
  MainImageRecordRepository,
};
