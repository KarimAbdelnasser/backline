import { db } from './db';

export type UsageModule = 'requests' | 'jobs' | 'deliveries' | 'charges';

/** Increment today's usage counter for a workspace/module (atomic upsert). */
export async function meter(workspaceId: string, module: UsageModule, by = 1): Promise<void> {
  try {
    await db().query(
      `insert into usage_daily (workspace_id, day, module, count)
       values ($1, current_date, $2, $3)
       on conflict (workspace_id, day, module)
       do update set count = usage_daily.count + $3`,
      [workspaceId, module, by],
    );
  } catch (e) {
    console.error('[backline] metering failed', e);
  }
}

/** Append to the audit log. Never breaks the request it describes. */
export async function audit(
  workspaceId: string,
  actor: string,
  action: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  try {
    await db().query(
      `insert into audit_log (workspace_id, actor, action, detail) values ($1,$2,$3,$4)`,
      [workspaceId, actor, action, JSON.stringify(detail)],
    );
  } catch (e) {
    console.error('[backline] audit failed', e);
  }
}
