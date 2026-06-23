import type { RequestContext } from "../../common/http";
import { InMemoryStore } from "../../common/in-memory-store";
import type { RoleName, TenantScopedRecord } from "../../../../../packages/shared/src";

type UserRecord = TenantScopedRecord & {
  email: string;
  displayName: string;
  status: "active" | "disabled";
  roles: RoleName[];
};

type RoleRecord = TenantScopedRecord & {
  name: RoleName;
  description: string;
  permissions: string[];
};

const now = new Date().toISOString();

const roleSeed: RoleRecord[] = [
  {
    id: "role_admin",
    tenantId: "tenant_demo",
    name: "admin",
    description: "Full platform access",
    permissions: ["*"],
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "role_viewer",
    tenantId: "tenant_demo",
    name: "viewer",
    description: "Read-only access",
    permissions: ["common:read"],
    createdAt: now,
    updatedAt: now,
  },
];

const userSeed: UserRecord[] = [
  {
    id: "user_demo_admin",
    tenantId: "tenant_demo",
    email: "admin@example.local",
    displayName: "Demo Admin",
    status: "active",
    roles: ["admin"],
    createdAt: now,
    updatedAt: now,
  },
];

export class AuthModule {
  private readonly users = new InMemoryStore<UserRecord>(userSeed);
  private readonly roles = new InMemoryStore<RoleRecord>(roleSeed);
  private readonly permissions = [
    "common:read",
    "files:write",
    "models:manage",
    "jobs:manage",
    "audit:read",
  ];

  me(context: RequestContext) {
    return (
      this.users.get(context.userId, context.tenantId) ??
      this.users.get("user_demo_admin", "tenant_demo")
    );
  }

  listUsers(context: RequestContext) {
    return this.users.list(context.tenantId);
  }

  listRoles(context: RequestContext) {
    return this.roles.list(context.tenantId);
  }

  listPermissions() {
    return this.permissions;
  }
}

