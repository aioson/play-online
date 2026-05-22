-- CreateEnum
CREATE TYPE "AppStatus" AS ENUM ('installing', 'running', 'stopped', 'error', 'uninstalling');

-- CreateEnum
CREATE TYPE "AppPortKind" AS ENUM ('marketplace');

-- CreateEnum
CREATE TYPE "CrashState" AS ENUM ('ok', 'crash_loop', 'stopped');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('install', 'uninstall', 'start', 'stop', 'restart', 'update', 'env_change', 'status_change', 'crash_loop_triggered');

-- CreateEnum
CREATE TYPE "AuditResult" AS ENUM ('success', 'partial', 'fail');

-- CreateTable
CREATE TABLE "installations" (
    "id" BIGINT NOT NULL DEFAULT 1,
    "aioson_play_id" VARCHAR(36) NOT NULL,
    "owner_user_id" VARCHAR(64) NOT NULL,
    "owner_email" VARCHAR(320) NOT NULL,
    "vps_hostname" VARCHAR(255) NOT NULL,
    "version" VARCHAR(32) NOT NULL,
    "installed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "installations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "apps" (
    "id" BIGSERIAL NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "version" VARCHAR(32) NOT NULL,
    "manifest_schema_version" VARCHAR(8) NOT NULL,
    "install_dir" VARCHAR(512) NOT NULL,
    "manifest_snapshot" JSONB NOT NULL,
    "status" "AppStatus" NOT NULL DEFAULT 'installing',
    "installed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_started_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "apps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_ports" (
    "id" BIGSERIAL NOT NULL,
    "app_id" BIGINT NOT NULL,
    "process_name" VARCHAR(64) NOT NULL DEFAULT 'default',
    "port" INTEGER NOT NULL,
    "kind" "AppPortKind" NOT NULL DEFAULT 'marketplace',
    "bound_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_ports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_runtimes" (
    "id" BIGSERIAL NOT NULL,
    "app_id" BIGINT NOT NULL,
    "pm2_process_id" VARCHAR(64),
    "last_seen" TIMESTAMP(3),
    "restart_count_60s" INTEGER NOT NULL DEFAULT 0,
    "crash_state" "CrashState" NOT NULL DEFAULT 'ok',
    "last_crash_error" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_runtimes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "install_audit_log" (
    "id" BIGSERIAL NOT NULL,
    "app_id" BIGINT,
    "app_slug" VARCHAR(64) NOT NULL,
    "action" "AuditAction" NOT NULL,
    "actor_user_id" VARCHAR(64) NOT NULL,
    "result" "AuditResult" NOT NULL,
    "error_message" TEXT,
    "metadata" JSONB,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "install_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "installations_aioson_play_id_key" ON "installations"("aioson_play_id");

-- CreateIndex
CREATE UNIQUE INDEX "apps_slug_key" ON "apps"("slug");

-- CreateIndex
CREATE INDEX "apps_status_idx" ON "apps"("status");

-- CreateIndex
CREATE INDEX "apps_updated_at_idx" ON "apps"("updated_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "app_ports_port_key" ON "app_ports"("port");

-- CreateIndex
CREATE INDEX "app_ports_kind_idx" ON "app_ports"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "app_ports_app_id_process_name_key" ON "app_ports"("app_id", "process_name");

-- CreateIndex
CREATE UNIQUE INDEX "app_runtimes_app_id_key" ON "app_runtimes"("app_id");

-- CreateIndex
CREATE INDEX "app_runtimes_crash_state_idx" ON "app_runtimes"("crash_state");

-- CreateIndex
CREATE INDEX "install_audit_log_app_id_idx" ON "install_audit_log"("app_id");

-- CreateIndex
CREATE INDEX "install_audit_log_timestamp_idx" ON "install_audit_log"("timestamp" DESC);

-- CreateIndex
CREATE INDEX "install_audit_log_action_timestamp_idx" ON "install_audit_log"("action", "timestamp" DESC);

-- CreateIndex
CREATE INDEX "install_audit_log_app_slug_timestamp_idx" ON "install_audit_log"("app_slug", "timestamp" DESC);

-- AddForeignKey
ALTER TABLE "app_ports" ADD CONSTRAINT "app_ports_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "app_runtimes" ADD CONSTRAINT "app_runtimes_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "install_audit_log" ADD CONSTRAINT "install_audit_log_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE SET NULL ON UPDATE CASCADE;

