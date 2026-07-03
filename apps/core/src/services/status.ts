import type { AppStatus } from '@prisma/client';

export function serviceStatusFromAppStatus(status: AppStatus) {
  switch (status) {
    case 'running':
      return 'running';
    case 'stopped':
      return 'stopped';
    case 'error':
      return 'failed';
    case 'installing':
      return 'building';
    case 'uninstalling':
      return 'archived';
  }
}
