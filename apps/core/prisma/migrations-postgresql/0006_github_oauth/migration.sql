-- Phase 8: GitHub OAuth connection — Postgres twin.
--
-- Ported by canal-repositorio (AC-CRP-15): the Repository channel reads
-- `github_connections`, and a native PostgreSQL install never had the table
-- because this twin was missing from the set. Same singleton shape as the
-- MySQL original; 0007 turns it into the multi-account table.
CREATE TABLE "github_connections" (
    "id" BIGINT NOT NULL DEFAULT 1,
    "access_token" VARCHAR(255) NOT NULL,
    "github_login" VARCHAR(64) NOT NULL,
    "avatar_url" VARCHAR(512),
    "connected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "github_connections_pkey" PRIMARY KEY ("id")
);
