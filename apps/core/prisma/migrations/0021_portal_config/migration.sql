-- play-online-cloud, integration (drift repair found by the Phase 1 lanes).
--
-- `model PortalConfig` has lived in schema.prisma since the portal landed and
-- never got a migration in any of the three sets: a database built from the
-- committed history has no `portal_config` table, so saving the portal
-- settings (`prisma.portalConfig.upsert` in apps/panel/lib/portal-actions.ts)
-- raised P2021 on every VPS installed by scripts/install.sh, and
-- `prisma migrate dev` stopped to ask for a name for exactly this table.
--
-- The DDL below is what `prisma migrate diff --from-empty --to-schema-datamodel`
-- emits for the model, verbatim. Additive only: a new table, no data touched.
-- Singleton `id = 1`, same shape as `installations` (ADR-05).

CREATE TABLE `portal_config` (
    `id` BIGINT NOT NULL DEFAULT 1,
    `company_name` VARCHAR(128) NULL,
    `company_logo` VARCHAR(512) NULL,
    `primary_color` VARCHAR(7) NOT NULL DEFAULT '#22c55e',
    `portal_port` INTEGER NOT NULL DEFAULT 3100,
    `site_app_id` BIGINT NULL,
    `landing_enabled` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
