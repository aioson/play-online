// Entry point for the `play-hosting` binary — the operator's side of the
// hosting mode (play-online-cloud Phase 4, CAP-cloud-hosting-provision).
//
// Same shape as `play-online` in apps/core: @oclif/core discovers the commands
// through package.json `oclif.commands` (set to "./dist/cli/commands"), and each
// file there exports a `default` extending BaseCommand. Six commands:
// tenant-create, tenant-list, tenant-suspend, tenant-resume, tenant-remove and
// reconcile.

import { execute } from '@oclif/core';

await execute({ dir: import.meta.url });
