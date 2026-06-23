import type { TenantScopedRecord } from "../../../../packages/shared/src";

type WithOptionalTenant = Partial<TenantScopedRecord> & Record<string, unknown>;

export class InMemoryStore<T extends WithOptionalTenant> {
  private readonly records = new Map<string, T & TenantScopedRecord>();

  constructor(seed: Array<T & TenantScopedRecord> = []) {
    seed.forEach((record) => this.records.set(record.id, record));
  }

  list(tenantId?: string): Array<T & TenantScopedRecord> {
    const records = Array.from(this.records.values());
    if (!tenantId) {
      return records;
    }

    return records.filter((record) => record.tenantId === tenantId);
  }

  get(id: string, tenantId?: string): (T & TenantScopedRecord) | undefined {
    const record = this.records.get(id);
    if (!record) {
      return undefined;
    }

    if (tenantId && record.tenantId !== tenantId) {
      return undefined;
    }

    return record;
  }

  create(input: T, tenantId: string): T & TenantScopedRecord {
    const now = new Date().toISOString();
    const record = {
      ...input,
      id: String(input.id ?? `id_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
      tenantId,
      createdAt: String(input.createdAt ?? now),
      updatedAt: now,
    } as T & TenantScopedRecord;

    this.records.set(record.id, record);
    return record;
  }

  patch(
    id: string,
    tenantId: string,
    patch: Partial<T>,
  ): (T & TenantScopedRecord) | undefined {
    const current = this.get(id, tenantId);
    if (!current) {
      return undefined;
    }

    const updated = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };

    this.records.set(id, updated);
    return updated;
  }
}

