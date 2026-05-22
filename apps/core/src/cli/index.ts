// Entry point for the `play-online` binary. Delegates to @oclif/core which
// discovers commands via package.json `oclif.commands` (set to
// "./dist/cli/commands"). Each command file exports `default` extending
// BaseCommand.

import { execute } from '@oclif/core';

await execute({ dir: import.meta.url });
