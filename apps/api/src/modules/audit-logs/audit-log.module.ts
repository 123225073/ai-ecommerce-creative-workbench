import { badRequest } from "../../common/errors";
import { readJsonBody, type RequestContext } from "../../common/http";
import { InMemoryStore } from "../../common/in-memory-store";
import type { IncomingMessage } from "node:http";
import type {
  AuditLogType,
  TenantScopedRecord,
} from "../../../../../packages/shared/src";

type AuditLogRecord = TenantScopedRecord & {
  type: AuditLogType;
  module: string;
  action: string;
  actorUserId: string;
  targetType?: string;
  targetId?: string;
  summary: string;
  result: "succeeded" | "failed" | "skipped";
  ipAddress?: string;
  userAgent?: string;
  metadataJson?: Record<string, unknown>;
};

export class AuditLogModule {
  private readonly logs = new InMemoryStore<AuditLogRecord>();

  list(context: RequestContext) {
    return this.logs.list(context.tenantId);
  }

  async create(req: IncomingMessage, context: RequestContext) {
    const body = await readJsonBody<Partial<AuditLogRecord>>(req);
    if (!body.type || !body.module || !body.action || !body.summary) {
      throw badRequest("type, module, action and summary are required");
    }

    return this.logs.create(
      {
        type: body.type,
        module: body.module,
        action: body.action,
        actorUserId: context.userId,
        targetType: body.targetType,
        targetId: body.targetId,
        summary: body.summary,
        result: body.result ?? "succeeded",
        ipAddress: body.ipAddress,
        userAgent: body.userAgent,
        metadataJson: body.metadataJson ?? {},
      } as AuditLogRecord,
      context.tenantId,
    );
  }
}

