import type { NextRequest } from 'next/server';
import { backupDownload } from '../../../../lib/backup-download.js';

export function GET(request: NextRequest) {
  return backupDownload(request, 'copies');
}
