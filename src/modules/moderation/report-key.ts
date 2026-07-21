import { createHash } from 'node:crypto';

import type { ReportTargetType } from '../../generated/prisma/client.js';

export function createActiveReportKey(
  reporterId: string,
  targetType: ReportTargetType,
  targetId: string,
): string {
  return createHash('sha256')
    .update(`${reporterId}:${targetType}:${targetId}`, 'utf8')
    .digest('hex');
}
