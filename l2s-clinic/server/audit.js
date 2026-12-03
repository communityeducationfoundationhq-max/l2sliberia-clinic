import { q } from './db.js';

// Writes one row to the append-only audit log.
// Pass a transaction runner as `db` to log inside a transaction.
export async function audit(ctx, action, { entityType = null, entityId = null, patientId = null, details = {} } = {}, db = null) {
  const runner = db ? db.q : q;
  await runner(
    `INSERT INTO audit_log (actor_user_id, actor_role, action, entity_type, entity_id, patient_id, ip, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      ctx.user ? ctx.user.id : null,
      ctx.user ? ctx.user.role_key : null,
      action,
      entityType,
      entityId,
      patientId,
      ctx.ip || null,
      JSON.stringify(details || {}),
    ],
  );
}
