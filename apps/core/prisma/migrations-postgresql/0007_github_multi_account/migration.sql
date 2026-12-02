-- Phase 8: GitHub multi-account support — Postgres twin.
-- Change from singleton (id=1) to auto-increment multi-row, ending in the
-- shape `schema.postgresql.prisma` declares (BIGSERIAL id, unique login).

-- Drop the old singleton row if it exists (safe — re-auth required)
DELETE FROM "github_connections";

-- Same sequence BIGSERIAL would have created, owned by the column
CREATE SEQUENCE "github_connections_id_seq" OWNED BY "github_connections"."id";
ALTER TABLE "github_connections" ALTER COLUMN "id" SET DEFAULT nextval('"github_connections_id_seq"');

ALTER TABLE "github_connections" ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true;
CREATE UNIQUE INDEX "github_connections_github_login_key" ON "github_connections"("github_login");
