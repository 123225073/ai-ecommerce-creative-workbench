# Local Infrastructure

This folder contains the local Docker services for the formal AI ecommerce workbench foundation.

## Services

| Service | Host port | Container port | Purpose |
|---|---:|---:|---|
| MySQL | 3307 | 3306 | Main business database |
| Redis | 6380 | 6379 | Cache and job queue base |
| Qdrant HTTP | 6333 | 6333 | Vector search |
| Qdrant gRPC | 6334 | 6334 | Vector search gRPC |
| MinIO API | 9002 | 9000 | File center object storage |
| MinIO Console | 9003 | 9001 | Local file storage console |

These ports are intentionally not the common defaults for MySQL, Redis, or MinIO so they do not collide with existing local services such as Dify or banana-slides.

## Start

1. Copy `.env.example` to `.env.local`.
2. Fill only local development values in `.env.local`.
3. Run:

```powershell
pnpm run infra:config
pnpm run infra:up
```

Stop services:

```powershell
pnpm run infra:down
```

Do not put real API keys, platform accounts, or production passwords in this folder.
