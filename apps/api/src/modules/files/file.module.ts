import { badRequest, notFound } from "../../common/errors";
import { readJsonBody, type RequestContext } from "../../common/http";
import { InMemoryStore } from "../../common/in-memory-store";
import type { IncomingMessage } from "node:http";
import type { TenantScopedRecord } from "../../../../../packages/shared/src";

type FileRecord = TenantScopedRecord & {
  originalName: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  checksum?: string;
  module: string;
  purpose: string;
  jobId?: string;
  createdBy: string;
  deletedAt?: string | null;
  metadataJson?: Record<string, unknown>;
};

export class FileModule {
  private readonly files = new InMemoryStore<FileRecord>();

  list(context: RequestContext) {
    return this.files.list(context.tenantId);
  }

  get(context: RequestContext, id: string) {
    const file = this.files.get(id, context.tenantId);
    if (!file) {
      throw notFound("File record not found");
    }

    return file;
  }

  async create(req: IncomingMessage, context: RequestContext) {
    const body = await readJsonBody<Partial<FileRecord>>(req);

    if (!body.originalName || !body.storagePath || !body.mimeType) {
      throw badRequest("originalName, storagePath and mimeType are required");
    }

    if (typeof body.sizeBytes !== "number" || body.sizeBytes < 0) {
      throw badRequest("sizeBytes must be a non-negative number");
    }

    return this.files.create(
      {
        originalName: body.originalName,
        storagePath: body.storagePath,
        mimeType: body.mimeType,
        sizeBytes: body.sizeBytes,
        checksum: body.checksum,
        module: body.module ?? "common",
        purpose: body.purpose ?? "uploaded_asset",
        jobId: body.jobId,
        createdBy: context.userId,
        deletedAt: null,
        metadataJson: body.metadataJson ?? {},
      } as FileRecord,
      context.tenantId,
    );
  }
}

