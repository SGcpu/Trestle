import type { FastifyInstance } from 'fastify';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { TrestleError, ERROR_CODES, paiseToInrString } from '@trestle/shared';
import type { DbConnection } from '../db/client.js';
import {
  bureauProfiles,
  enachMandates,
  entityIdentifiers,
  mockAccounts,
  mockCustomers,
  upiMandates,
  worldCausalEvents,
  workspaces,
} from '../db/schema.js';
import { synthesizePersonas, SynthesizePersonaSchema } from './synthesizer.js';
import { advanceVirtualClock } from './clock.js';

export function registerWorldRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  // 1. Financial DNA Persona Synthesizer
  app.post('/api/v2/world/personas/synthesize', async (request, reply) => {
    const ws = request.workspace!;
    const input = SynthesizePersonaSchema.parse(request.body ?? {});
    const personas = await synthesizePersonas(db, ws.id, input, ws.virtualNow);
    return reply.status(201).send({
      count: personas.length,
      personas,
    });
  });

  // 2. Virtual Simulation Clock
  app.get('/api/v2/world/clock', async (request) => {
    const ws = request.workspace!;
    const realNow = new Date();
    const virtualNow = new Date(ws.virtualNow);
    const offsetDays = Math.round((virtualNow.getTime() - realNow.getTime()) / 86_400_000);
    return {
      virtualNow: virtualNow.toISOString(),
      realNow: realNow.toISOString(),
      offsetDays,
      worldMode: ws.worldMode,
    };
  });

  app.post('/api/v2/world/clock/advance', async (request) => {
    const ws = request.workspace!;
    const body = z
      .object({
        days: z.number().int().min(1).max(365).optional(),
        months: z.number().int().min(1).max(12).optional(),
      })
      .parse(request.body ?? {});

    const daysToAdvance = body.days ?? (body.months ? body.months * 30 : 1);
    return advanceVirtualClock(db, ws.id, daysToAdvance);
  });

  app.post('/api/v2/world/clock/reset', async (request) => {
    const ws = request.workspace!;
    const now = new Date();
    await db
      .update(workspaces)
      .set({ virtualNow: now, updatedAt: now })
      .where(eq(workspaces.id, ws.id));

    return {
      virtualNow: now.toISOString(),
      realNow: now.toISOString(),
      offsetDays: 0,
      worldMode: ws.worldMode,
    };
  });

  // 3. Causal Events Feed
  app.get<{ Querystring: { customerId?: string; limit?: string } }>(
    '/api/v2/world/causal-events',
    async (request) => {
      const ws = request.workspace!;
      const limit = Math.min(100, Math.max(1, Number(request.query.limit || 50)));
      const cond = request.query.customerId
        ? and(
            eq(worldCausalEvents.workspaceId, ws.id),
            eq(worldCausalEvents.customerId, request.query.customerId),
          )
        : eq(worldCausalEvents.workspaceId, ws.id);

      const events = await db
        .select()
        .from(worldCausalEvents)
        .where(cond)
        .orderBy(desc(worldCausalEvents.createdAt))
        .limit(limit);

      return { events };
    },
  );

  // 4. Customer 360° Unified Living Profile
  app.get<{ Params: { customerId: string } }>(
    '/api/v2/world/customer-360/:customerId',
    async (request) => {
      const ws = request.workspace!;
      const [customer] = await db
        .select()
        .from(mockCustomers)
        .where(
          and(
            eq(mockCustomers.id, request.params.customerId),
            eq(mockCustomers.workspaceId, ws.id),
          ),
        )
        .limit(1);

      if (!customer) {
        throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Customer not found');
      }

      const accounts = await db
        .select()
        .from(mockAccounts)
        .where(eq(mockAccounts.customerId, customer.id));

      const identifiers = await db
        .select()
        .from(entityIdentifiers)
        .where(
          and(
            eq(entityIdentifiers.workspaceId, ws.id),
            eq(entityIdentifiers.customerId, customer.id),
          ),
        );

      const [bureau] = await db
        .select()
        .from(bureauProfiles)
        .where(
          and(
            eq(bureauProfiles.workspaceId, ws.id),
            eq(bureauProfiles.pan, customer.pan.toUpperCase()),
          ),
        )
        .limit(1);

      const causalEvents = await db
        .select()
        .from(worldCausalEvents)
        .where(
          and(
            eq(worldCausalEvents.workspaceId, ws.id),
            eq(worldCausalEvents.customerId, customer.id),
          ),
        )
        .orderBy(desc(worldCausalEvents.createdAt))
        .limit(50);

      const enachRows = await db
        .select()
        .from(enachMandates)
        .where(
          and(
            eq(enachMandates.workspaceId, ws.id),
            eq(enachMandates.customerMobile, customer.mobile),
          ),
        );

      const upiRows = customer.primaryVpa
        ? await db
            .select()
            .from(upiMandates)
            .where(
              and(eq(upiMandates.workspaceId, ws.id), eq(upiMandates.vpa, customer.primaryVpa)),
            )
        : [];

      const totalBankBalancePaise = accounts
        .filter((a) => a.fiType === 'DEPOSIT')
        .reduce((s, a) => s + a.currentBalancePaise, 0n);

      const portfolioValuePaise = accounts
        .filter((a) => ['MUTUAL_FUNDS', 'EQUITIES', 'TERM_DEPOSIT', 'NPS', 'RECURRING_DEPOSIT'].includes(a.fiType))
        .reduce((s, a) => s + a.currentBalancePaise, 0n);

      return {
        customer,
        identifiers,
        kpis: {
          totalBankBalanceInr: paiseToInrString(totalBankBalancePaise),
          portfolioValueInr: paiseToInrString(portfolioValuePaise),
          bureauScore: bureau?.score ?? -1,
          bureauBand: bureau?.scoreBand ?? 'NTC',
          activeMandatesCount:
            enachRows.filter((m) => m.status === 'ACTIVE').length +
            upiRows.filter((m) => m.status === 'ACTIVE').length,
        },
        accounts: accounts.map((a) => ({
          ...a,
          openingBalancePaise: a.openingBalancePaise.toString(),
          currentBalancePaise: a.currentBalancePaise.toString(),
          currentBalanceInr: paiseToInrString(a.currentBalancePaise),
        })),
        bureau: bureau ?? null,
        enachMandates: enachRows.map((m) => ({
          ...m,
          maxAmountPaise: m.maxAmountPaise.toString(),
          maxAmountInr: paiseToInrString(m.maxAmountPaise),
        })),
        causalEvents,
      };
    },
  );
}
