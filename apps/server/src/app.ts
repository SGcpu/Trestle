import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import rawBody from 'fastify-raw-body';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { buildErrorEnvelope, OpenSetuError, ERROR_CODES } from '@opensetu/shared';
import { createDbConnection, type DbConnection } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabase } from './db/seed.js';
import { systemKeys } from './db/schema.js';
import { registerWorkspaceRoutes } from './modules/workspace/routes.js';
import { registerWebhookRoutes } from './modules/webhooks/routes.js';
import { registerAaRoutes } from './modules/aa/routes.js';
import { processFiSessions } from './modules/aa/worker.js';
import { registerUpiRoutes } from './modules/upi/routes.js';
import { processDelayedUpiSettlements } from './modules/upi/worker.js';
import { registerKycRoutes } from './modules/kyc/routes.js';
import { registerBbpsRoutes } from './modules/bbps/routes.js';
import { registerCryptoPlaygroundRoutes } from './modules/crypto/routes.js';
import { startBackgroundWorker, type WorkerHandle } from './workers/engine.js';
import { authenticateRequest } from './middleware/auth.js';
import { checkIdempotency, storeIdempotencyResult } from './middleware/idempotency.js';
import { applyChaosAndLatency } from './middleware/chaos.js';

export interface BuildAppOptions {
  databaseUrl?: string;
  port?: number;
  enableWorker?: boolean;
  mountFrontend?: boolean;
  logger?: boolean;
}

export interface BuiltApp {
  app: FastifyInstance;
  conn: DbConnection;
  worker?: WorkerHandle;
  close: () => Promise<void>;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<BuiltApp> {
  const port = options.port ?? Number(process.env.PORT || 4000);
  const conn = await createDbConnection(options.databaseUrl);
  await runMigrations(conn);
  await seedDatabase(conn.db, port);

  const app = Fastify({
    logger: options.logger ?? false,
  });

  await app.register(rawBody, {
    field: 'rawBody',
    global: true,
    encoding: false,
    runFirst: true,
  });

  await app.register(multipart, {
    limits: {
      fileSize: 10 * 1024 * 1024, // 10 MB
    },
  });

  // Assign traceId on every request
  app.addHook('onRequest', async (request) => {
    request.traceId = `trc_${crypto.randomBytes(8).toString('hex')}`;
  });

  // Central Auth, Idempotency & Chaos preHandler for /api/v2/*
  app.addHook('preHandler', async (request, reply) => {
    const urlPath = request.url.split('?')[0];
    if (!urlPath.startsWith('/api/v2/')) return;

    // Public unauthenticated endpoints
    if (urlPath.startsWith('/api/v2/sim/webhook-sink/') && request.method === 'POST') {
      return;
    }

    // Browser asset endpoints (<img>, <iframe>, <a download>) default to dev_sandbox_01 if no auth headers sent
    const isBrowserAsset =
      request.method === 'GET' &&
      (urlPath.endsWith('/image') ||
        urlPath.endsWith('/source-pdf') ||
        urlPath.endsWith('/signed-pdf'));
    if (
      isBrowserAsset &&
      !request.headers.authorization &&
      !request.headers['x-client-id'] &&
      !request.headers['x-opensetu-console']
    ) {
      request.headers['x-opensetu-console'] = '1';
    }

    const ws = await authenticateRequest(conn.db, request, reply, {
      allowConsoleBypass: true,
    });

    // Skip chaos on workspace config & reset routes so user can always disable chaos
    if (!urlPath.startsWith('/api/v2/workspaces/') && urlPath !== '/api/v2/sim/reset') {
      await applyChaosAndLatency(ws);
    }

    const replayed = await checkIdempotency(conn.db, request, reply);
    if (replayed) {
      return reply;
    }
  });

  app.addHook('onSend', async (request, reply, payload) => {
    if (
      request.workspace &&
      request.headers['idempotency-key'] &&
      !reply.getHeader('x-idempotent-replayed') &&
      typeof payload === 'string'
    ) {
      const headers: Record<string, string> = {};
      const rawHeaders = reply.getHeaders();
      for (const [k, v] of Object.entries(rawHeaders)) {
        if (typeof v === 'string') headers[k] = v;
      }
      await storeIdempotencyResult(conn.db, request, reply.statusCode, headers, payload);
    }
    return payload;
  });

  // Canonical Error Handler
  app.setErrorHandler((error, request, reply) => {
    const traceId = request.traceId || `trc_${crypto.randomBytes(8).toString('hex')}`;

    if (error instanceof OpenSetuError) {
      return reply
        .status(error.statusCode)
        .send(buildErrorEnvelope(error.code, error.message, traceId, error.details));
    }

    if (error instanceof ZodError) {
      return reply
        .status(400)
        .send(
          buildErrorEnvelope(
            ERROR_CODES.VALIDATION_ERROR,
            'Request validation failed',
            traceId,
            { issues: error.issues },
          ),
        );
    }

    const fastifyErr = error as { statusCode?: number; code?: string; message?: string };
    if (fastifyErr.statusCode && fastifyErr.statusCode < 500) {
      return reply
        .status(fastifyErr.statusCode)
        .send(
          buildErrorEnvelope(
            fastifyErr.code || ERROR_CODES.VALIDATION_ERROR,
            fastifyErr.message || 'Bad Request',
            traceId,
          ),
        );
    }

    request.log?.error?.(error);
    return reply
      .status(500)
      .send(
        buildErrorEnvelope(
          ERROR_CODES.INTERNAL_ERROR,
          fastifyErr.message || 'Internal Server Error',
          traceId,
        ),
      );
  });

  // Health Check
  app.get('/health', async () => {
    return {
      status: 'ok',
      service: 'opensetu',
      driver: conn.driver,
      timestamp: new Date().toISOString(),
    };
  });

  // JWKS endpoint
  app.get('/.well-known/jwks.json', async () => {
    const keys = await conn.db.select().from(systemKeys);
    return {
      keys: keys.map((k) => k.publicJwk),
    };
  });

  // Register domain modules
  registerWorkspaceRoutes(app, conn);
  registerWebhookRoutes(app, conn);
  registerAaRoutes(app, conn);
  registerUpiRoutes(app, conn);
  registerKycRoutes(app, conn);
  registerBbpsRoutes(app, conn);
  registerCryptoPlaygroundRoutes(app, conn);

  if (options.mountFrontend) {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const webRoot = path.resolve(__dirname, '../../web');
    const webDist = path.join(webRoot, 'dist');
    const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(webDist);

    if (isProd) {
      await app.register(fastifyStatic, {
        root: webDist,
        wildcard: false,
      });
      app.setNotFoundHandler((request, reply) => {
        const urlPath = request.url.split('?')[0];
        if (
          urlPath.startsWith('/api/') ||
          urlPath.startsWith('/v1/') ||
          urlPath.startsWith('/.well-known/')
        ) {
          return reply
            .status(404)
            .send(buildErrorEnvelope(ERROR_CODES.NOT_FOUND, `Route ${request.method} ${urlPath} not found`, request.traceId));
        }
        return reply.sendFile('index.html');
      });
    } else if (fs.existsSync(webRoot)) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        root: webRoot,
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.addHook('onClose', async () => {
        await vite.close();
      });
      app.setNotFoundHandler((request, reply) => {
        const urlPath = request.url.split('?')[0];
        if (
          urlPath.startsWith('/api/') ||
          urlPath.startsWith('/v1/') ||
          urlPath.startsWith('/.well-known/')
        ) {
          return reply
            .status(404)
            .send(buildErrorEnvelope(ERROR_CODES.NOT_FOUND, `Route ${request.method} ${urlPath} not found`, request.traceId));
        }
        reply.hijack();
        vite.middlewares(request.raw, reply.raw, () => {
          reply.raw.statusCode = 404;
          reply.raw.end('Not Found');
        });
      });
    }
  }

  const worker = options.enableWorker
    ? startBackgroundWorker(conn, [processFiSessions, processDelayedUpiSettlements])
    : undefined;

  const close = async () => {
    worker?.stop();
    await app.close();
    await conn.close();
  };

  return { app, conn, worker, close };
}
