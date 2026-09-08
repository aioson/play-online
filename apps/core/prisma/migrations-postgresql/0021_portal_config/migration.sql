-- play-online-cloud, integration (drift repair found by the Phase 1 lanes) —
-- Postgres.
--
-- Same additive shape as the MySQL twin: `portal_config` existed in the
-- datamodel and in no migration, so a database built from the committed
-- history had no such table and saving the portal settings raised P2021.
-- DDL is what `prisma migrate diff --from-empty --to-schema-datamodel` emits
-- for schema.postgresql.prisma, verbatim.

CREATE TABLE "portal_config" (
    "id" BIGINT NOT NULL DEFAULT 1,
    "company_name" VARCHAR(128),
    "company_logo" VARCHAR(512),
    "primary_color" VARCHAR(7) NOT NULL DEFAULT '#22c55e',
    "portal_port" INTEGER NOT NULL DEFAULT 3100,
    "site_app_id" BIGINT,
    "landing_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "portal_config_pkey" PRIMARY KEY ("id")
);
