-- Phase 8: GitHub OAuth connection
CREATE TABLE `github_connections` (
    `id` BIGINT NOT NULL DEFAULT 1,
    `access_token` VARCHAR(255) NOT NULL,
    `github_login` VARCHAR(64) NOT NULL,
    `avatar_url` VARCHAR(512) NULL,
    `connected_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
