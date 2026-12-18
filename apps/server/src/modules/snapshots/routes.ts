import type { FastifyInstance } from 'fastify';
import type { DbConnection } from '../../db/client.js';
import { exportWorkspaceSnapshot, importWorkspaceSnapshot } from './service.js';

export function registerSnapshotRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  app.get('/api/v2/snapshots/export', async (request, reply) => {
    const ws = request.workspace!;
    const snapshot = await exportWorkspaceSnapshot(db, ws.id);
    reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="trestle-seed-${ws.id}.json"`)
      .send(JSON.stringify(snapshot, null, 2));
  });

  app.post<{ Querystring: { mode?: string } }>(
    '/api/v2/snapshots/import',
    async (request, reply) => {
      const ws = request.workspace!;
      const mode = request.query.mode === 'new_project' ? 'new_project' : 'replace';
      const result = await importWorkspaceSnapshot(db, ws.id, request.body, mode);
      return reply.status(200).send(result);
    },
  );
}
