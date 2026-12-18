import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { eq, and, desc, asc } from 'drizzle-orm';
import { z } from 'zod';
import { TrestleError, ERROR_CODES } from '@trestle/shared';
import type { DbConnection } from '../../db/client.js';
import { bureauProfiles, bureauPullLogs } from '../../db/schema.js';
import {
  computeScoreBand,
  computeDerivedAttributes,
  computeScoreFactors,
  generateDeterministicBureauProfile,
  type BureauTradeline,
  type BureauEnquiry,
} from './seed.js';
import { observabilityHub } from '../observability/hub.js';
import { resolveIdentity } from '../../world/identity-graph.js';
import { onBureauReportPulled } from '../../world/causal-dag.js';

const BureauReportRequestSchema = z.object({
  bureau: z.enum(['CIBIL', 'EXPERIAN', 'CRIF']).default('CIBIL'),
  pan: z.string().min(10).max(10),
  fullName: z.string().min(1).max(120).optional(),
  mobile: z.string().min(10).max(15).optional(),
  consent: z
    .object({
      purpose: z.string().min(1),
      consentText: z.string().min(1),
      consentTimestamp: z.string().min(1),
    })
    .optional(),
});

export function registerBureauRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  // 1. Pull Credit Bureau Report (requires mandatory consent)
  app.post('/api/v2/bureau/report', async (request, reply) => {
    const ws = request.workspace!;
    const body = BureauReportRequestSchema.parse(request.body);

    if (!body.consent) {
      throw new TrestleError(
        400,
        ERROR_CODES.CONSENT_REQUIRED,
        'Explicit borrower consent object { purpose, consentText, consentTimestamp } is required for CIC bureau pull',
      );
    }

    const pan = body.pan.toUpperCase();
    const [stored] = await db
      .select()
      .from(bureauProfiles)
      .where(and(eq(bureauProfiles.workspaceId, ws.id), eq(bureauProfiles.pan, pan)))
      .limit(1);

    const profile = stored
      ? {
          pan: stored.pan,
          fullName: stored.fullName,
          score: stored.score,
          scoreBand: stored.scoreBand,
          tradelines: stored.tradelinesJson as unknown as BureauTradeline[],
          enquiries: stored.enquiriesJson as unknown as BureauEnquiry[],
        }
      : generateDeterministicBureauProfile(pan, body.fullName);

    const derivedAttributes = computeDerivedAttributes(profile.tradelines, profile.enquiries);
    const scoreFactors = computeScoreFactors(profile.score, derivedAttributes);
    const reportId = `bur_${crypto.randomBytes(8).toString('hex')}`;
    const generatedAt = new Date().toISOString();

    const responsePayload = {
      reportId,
      bureau: body.bureau,
      generatedAt,
      pan: profile.pan,
      fullName: profile.fullName,
      score: profile.score,
      scoreBand: profile.scoreBand,
      scoreFactors,
      derivedAttributes,
      tradelines: profile.tradelines,
      enquiries: profile.enquiries,
    };

    await db.insert(bureauPullLogs).values({
      id: reportId,
      workspaceId: ws.id,
      bureauProvider: body.bureau,
      pan,
      score: profile.score,
      consentPurpose: body.consent.purpose,
      consentTimestamp: new Date(body.consent.consentTimestamp),
      responseJson: responsePayload as unknown as Record<string, unknown>,
    });

    observabilityHub.emitEvent('object.transition', {
      workspaceId: ws.id,
      resourceId: reportId,
      status: `${body.bureau}:${profile.score}`,
    });

    if (ws.worldMode !== 'CLASSIC_STUB') {
      const idRes = await resolveIdentity(db, ws.id, 'PAN', pan);
      if (idRes.tier === 'LIVE_ENTITY') {
        await onBureauReportPulled(
          db,
          ws.id,
          idRes.customer,
          ws.name,
          body.consent.purpose,
          reportId,
          ws.virtualNow,
        );
      }
    }

    return reply.status(200).send(responsePayload);
  });

  // 2. List Stored Bureau Profiles in Workspace
  app.get('/api/v2/bureau/profiles', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(bureauProfiles)
      .where(eq(bureauProfiles.workspaceId, ws.id))
      .orderBy(asc(bureauProfiles.fullName));
    return { profiles: rows };
  });

  // 3. Live Score / Tradelines / Enquiries Override
  app.put<{ Params: { pan: string } }>('/api/v2/bureau/profiles/:pan', async (request) => {
    const ws = request.workspace!;
    const pan = request.params.pan.toUpperCase();
    const body = z
      .object({
        score: z.number().int().min(-1).max(900),
        fullName: z.string().min(1).optional(),
        tradelines: z.array(z.record(z.unknown())).optional(),
        enquiries: z.array(z.record(z.unknown())).optional(),
      })
      .parse(request.body);

    const scoreBand = computeScoreBand(body.score);
    const [existing] = await db
      .select()
      .from(bureauProfiles)
      .where(and(eq(bureauProfiles.workspaceId, ws.id), eq(bureauProfiles.pan, pan)))
      .limit(1);

    if (existing) {
      const [updated] = await db
        .update(bureauProfiles)
        .set({
          score: body.score,
          scoreBand,
          ...(body.fullName ? { fullName: body.fullName } : {}),
          ...(body.tradelines !== undefined ? { tradelinesJson: body.tradelines } : {}),
          ...(body.enquiries !== undefined ? { enquiriesJson: body.enquiries } : {}),
          updatedAt: new Date(),
        })
        .where(eq(bureauProfiles.id, existing.id))
        .returning();
      return { profile: updated };
    }

    const [created] = await db
      .insert(bureauProfiles)
      .values({
        id: `bprof_${crypto.randomBytes(6).toString('hex')}`,
        workspaceId: ws.id,
        pan,
        fullName: body.fullName || `Override ${pan}`,
        score: body.score,
        scoreBand,
        tradelinesJson: body.tradelines ?? [],
        enquiriesJson: body.enquiries ?? [],
      })
      .returning();
    return { profile: created };
  });

  // 4. List Bureau Pull Logs
  app.get('/api/v2/bureau/pulls', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(bureauPullLogs)
      .where(eq(bureauPullLogs.workspaceId, ws.id))
      .orderBy(desc(bureauPullLogs.createdAt))
      .limit(100);
    return { pulls: rows };
  });
}
