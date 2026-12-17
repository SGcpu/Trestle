import { eq, inArray, sql } from 'drizzle-orm';
import { paiseToInrString } from '@opensetu/shared';
import type { DbConnection } from '../../db/client.js';
import { upiPayments, upiQrs, workspaces } from '../../db/schema.js';
import { enqueueWebhook } from '../webhooks/service.js';

export async function processDelayedUpiSettlements(conn: DbConnection): Promise<void> {
  const { db } = conn;
  const now = new Date();

  const claimed = await db.execute(sql`
    UPDATE upi_payments
    SET status = 'PAID', settled_at = NOW()
    WHERE id IN (
      SELECT id FROM upi_payments
      WHERE status = 'PENDING_SETTLEMENT' AND settle_after <= NOW()
      ORDER BY settle_after ASC
      LIMIT 10
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id
  `);
  const claimedIds = (claimed.rows as Array<{ id: string }>).map((r) => r.id);
  if (claimedIds.length === 0) return;

  const due = await db.select().from(upiPayments).where(inArray(upiPayments.id, claimedIds));

  for (const pay of due) {
    const rrn = pay.rrn || `${Math.floor(100000000000 + Math.random() * 899999999999)}`;
    await db
      .update(upiPayments)
      .set({
        status: 'PAID',
        rrn,
        settledAt: now,
      })
      .where(eq(upiPayments.id, pay.id));

    if (pay.qrId) {
      const qrRows = await db.select().from(upiQrs).where(eq(upiQrs.id, pay.qrId)).limit(1);
      if (qrRows.length > 0 && qrRows[0].qrType === 'DYNAMIC') {
        await db.update(upiQrs).set({ status: 'PAID' }).where(eq(upiQrs.id, pay.qrId));
      }
    }

    const wsRows = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, pay.workspaceId))
      .limit(1);

    if (wsRows.length > 0) {
      await enqueueWebhook(db, wsRows[0], 'PAYMENT_SUCCESS', {
        paymentId: pay.id,
        qrId: pay.qrId,
        amount: paiseToInrString(pay.amountPaise),
        rrn,
        payerVpa: pay.payerVpa,
      });
    }
  }
}
