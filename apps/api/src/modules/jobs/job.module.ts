import { badRequest, notFound } from "../../common/errors";
import { readJsonBody, type RequestContext } from "../../common/http";
import { InMemoryStore } from "../../common/in-memory-store";
import type { IncomingMessage } from "node:http";
import type { JobStatus, TenantScopedRecord } from "../../../../../packages/shared/src";

type JobRecord = TenantScopedRecord & {
  type: string;
  module: string;
  status: JobStatus;
  progress: number;
  inputJson?: Record<string, unknown>;
  outputJson?: Record<string, unknown>;
  errorMessage?: string;
  startedAt?: string;
  finishedAt?: string;
  createdBy: string;
};

export class JobModule {
  private readonly jobs = new InMemoryStore<JobRecord>();

  list(context: RequestContext) {
    return this.jobs.list(context.tenantId);
  }

  get(context: RequestContext, id: string) {
    const job = this.jobs.get(id, context.tenantId);
    if (!job) {
      throw notFound("Job not found");
    }

    return job;
  }

  async create(req: IncomingMessage, context: RequestContext) {
    const body = await readJsonBody<Partial<JobRecord>>(req);
    if (!body.type || !body.module) {
      throw badRequest("type and module are required");
    }

    return this.jobs.create(
      {
        type: body.type,
        module: body.module,
        status: body.status ?? "pending",
        progress: body.progress ?? 0,
        inputJson: body.inputJson ?? {},
        outputJson: body.outputJson,
        errorMessage: body.errorMessage,
        startedAt: body.startedAt,
        finishedAt: body.finishedAt,
        createdBy: context.userId,
      } as JobRecord,
      context.tenantId,
    );
  }

  async updateProgress(req: IncomingMessage, context: RequestContext, id: string) {
    const body = await readJsonBody<Partial<JobRecord>>(req);
    const progress = Number(body.progress);

    if (!Number.isFinite(progress) || progress < 0 || progress > 100) {
      throw badRequest("progress must be between 0 and 100");
    }

    const updated = this.jobs.patch(id, context.tenantId, {
      progress,
      status: body.status,
      outputJson: body.outputJson,
      errorMessage: body.errorMessage,
      startedAt: body.startedAt,
      finishedAt: body.finishedAt,
    } as Partial<JobRecord>);

    if (!updated) {
      throw notFound("Job not found");
    }

    return updated;
  }
}

