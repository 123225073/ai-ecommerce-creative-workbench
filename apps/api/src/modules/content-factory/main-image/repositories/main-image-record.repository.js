const { existsSync, readFileSync } = require("node:fs");
const { mkdir, readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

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
  return [...primary, ...secondary]
    .filter((item) => {
      const value = item?.[key];
      if (!value || seen.has(value)) return false;
      seen.add(value);
      return true;
    })
    .sort((left, right) =>
      String(right.createdAt || right.updatedAt || "").localeCompare(String(left.createdAt || left.updatedAt || "")),
    );
}

class MainImageRecordRepository {
  constructor(options = {}) {
    const workspaceRoot = findWorkspaceRoot();
    this.storePath = options.storePath || path.join(workspaceRoot, "storage", "main-image", "main-image-store.json");
    this.legacyStorePath = path.join(workspaceRoot, "apps", "api", "storage", "main-image", "main-image-store.json");
    this.storeLock = Promise.resolve();
  }

  async ensureStore() {
    await mkdir(path.dirname(this.storePath), { recursive: true });
    try {
      await readFile(this.storePath, "utf8");
    } catch {
      await this.writeStore(emptyStore());
    }
  }

  async readStoreUnlocked() {
    await this.ensureStore();
    let lastError = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const store = JSON.parse(await readFile(this.storePath, "utf8"));
        return await this.mergeLegacyStore(store);
      } catch (error) {
        lastError = error;
        await delay(20);
      }
    }
    throw lastError || new Error(`Unable to read main-image store: ${this.storePath}`);
  }

  async readStore() {
    await this.storeLock.catch(() => undefined);
    return this.readStoreUnlocked();
  }

  async writeStore(store) {
    await mkdir(path.dirname(this.storePath), { recursive: true });
    await writeFile(this.storePath, JSON.stringify(store, null, 2), "utf8");
  }

  async withStore(mutator) {
    const operation = this.storeLock.then(async () => {
      const store = await this.readStoreUnlocked();
      const result = await mutator(store);
      await this.writeStore(store);
      return result;
    });
    this.storeLock = operation.catch(() => undefined);
    return operation;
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
    return this.withStore((store) => {
      store.files.unshift(file);
      return file;
    });
  }

  async findFile(fileId) {
    const store = await this.readStore();
    return store.files.find((file) => file.fileId === fileId) || null;
  }

  async createRecord(record) {
    return this.withStore((store) => {
      store.records.unshift(record);
      return record;
    });
  }

  async updateRecord(recordId, patch) {
    return this.withStore((store) => {
      const record = store.records.find((item) => item.id === recordId);
      if (!record) return null;
      Object.assign(record, patch, { updatedAt: new Date().toISOString() });
      return record;
    });
  }

  async findRecord(recordId) {
    const store = await this.readStore();
    return store.records.find((item) => item.id === recordId) || null;
  }

  async removeGeneratedAsset(recordId, assetId) {
    return this.withStore((store) => {
      const record = store.records.find((item) => item.id === recordId);
      if (!record) return null;
      const beforeCount = Array.isArray(record.generatedAssets) ? record.generatedAssets.length : 0;
      record.generatedAssets = (record.generatedAssets || []).filter((asset) => asset.id !== assetId);
      if (record.generatedAssets.length === beforeCount) return null;
      Object.assign(record, {
        status: record.generatedAssets.length ? record.status : "failed",
        updatedAt: new Date().toISOString(),
        errorMessage: record.generatedAssets.length
          ? record.errorMessage
          : "Generated asset was removed from page history. File-center record is retained.",
      });
      return record;
    });
  }

  async removeGeneratedAssets(items = []) {
    return this.withStore((store) => {
      const refsByRecord = new Map();
      items.forEach((item) => {
        const recordId = String(item?.recordId || "");
        const assetId = String(item?.assetId || "");
        if (!recordId || !assetId) return;
        if (!refsByRecord.has(recordId)) refsByRecord.set(recordId, new Set());
        refsByRecord.get(recordId).add(assetId);
      });

      let deletedCount = 0;
      const updatedRecords = [];
      store.records.forEach((record) => {
        const assetIds = refsByRecord.get(record.id);
        if (!assetIds || !Array.isArray(record.generatedAssets)) return;
        const beforeCount = record.generatedAssets.length;
        record.generatedAssets = record.generatedAssets.filter((asset) => !assetIds.has(asset.id));
        const removed = beforeCount - record.generatedAssets.length;
        if (!removed) return;
        deletedCount += removed;
        Object.assign(record, {
          status: record.generatedAssets.length ? record.status : "failed",
          updatedAt: new Date().toISOString(),
          errorMessage: record.generatedAssets.length
            ? record.errorMessage
            : "Generated assets were removed from page history. File-center records are retained.",
        });
        updatedRecords.push(record);
      });

      return { deletedCount, records: updatedRecords };
    });
  }

  async listRecords({ page = 1, pageSize = 20 } = {}) {
    const store = await this.readStore();
    const visibleRecords = store.records.filter(
      (record) =>
        record.status !== "deleted" &&
        (!Array.isArray(record.generatedAssets) || record.generatedAssets.length > 0 || record.status === "running"),
    );
    const start = (page - 1) * pageSize;
    return {
      items: visibleRecords.slice(start, start + pageSize),
      pagination: { page, pageSize, total: visibleRecords.length },
    };
  }

  async createTask(task) {
    return this.withStore((store) => {
      store.tasks.unshift(task);
      return task;
    });
  }

  async updateTask(taskId, patch) {
    return this.withStore((store) => {
      const task = store.tasks.find((item) => item.jobId === taskId);
      if (!task) return null;
      Object.assign(task, patch, { updatedAt: new Date().toISOString() });
      return task;
    });
  }

  async findTask(taskId) {
    const store = await this.readStore();
    return store.tasks.find((item) => item.jobId === taskId) || null;
  }
}

module.exports = {
  MainImageRecordRepository,
};
