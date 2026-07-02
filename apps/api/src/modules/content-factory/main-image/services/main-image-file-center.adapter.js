const { mkdir, writeFile } = require("node:fs/promises");
const { existsSync, readFileSync } = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");
const { MAIN_IMAGE_MODULE } = require("../constants.js");

function extensionFromMime(mimeType) {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/webp") return "webp";
  return "png";
}

function dataUrlToBuffer(dataUrl) {
  const [, meta = "", base64 = ""] = dataUrl.match(/^data:([^;]+);base64,(.+)$/) || [];
  if (!meta || !base64) {
    throw new Error("Invalid image dataUrl.");
  }
  const buffer = Buffer.from(base64, "base64");
  if (!buffer.length) {
    throw new Error("Image dataUrl is empty.");
  }
  return { mimeType: meta || "image/png", buffer };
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

class MainImageFileCenterAdapter {
  constructor({ repository, storageRoot } = {}) {
    this.repository = repository;
    this.storageRoot = storageRoot || path.join(findWorkspaceRoot(), "storage", "file-center", "content-factory", "main-image");
  }

  async saveDataUrl({ dataUrl, originalName, purpose, tenantId, createdBy, taskId }) {
    const parsed = dataUrlToBuffer(dataUrl);
    const fileId = `file_${crypto.randomUUID()}`;
    const ext = extensionFromMime(parsed.mimeType);
    const storagePath = path.join(this.storageRoot, `${fileId}.${ext}`);
    await mkdir(path.dirname(storagePath), { recursive: true });
    await writeFile(storagePath, parsed.buffer);

    const asset = {
      fileId,
      originalName,
      mimeType: parsed.mimeType,
      sizeBytes: parsed.buffer.length,
      purpose,
      module: MAIN_IMAGE_MODULE,
      tenantId,
      createdBy,
      taskId,
      storagePath,
      previewUrl: `/api/v1/files/${fileId}/preview`,
      downloadUrl: `/api/v1/files/${fileId}/download`,
      createdAt: new Date().toISOString(),
    };
    if (this.repository) await this.repository.addFile(asset);
    return asset;
  }
}

module.exports = {
  MainImageFileCenterAdapter,
};
