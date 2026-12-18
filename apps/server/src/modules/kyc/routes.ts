import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  PanVerifySchema,
  BankAccountVerifySchema,
  GstinVerifySchema,
  TrestleError,
  ERROR_CODES,
} from '@trestle/shared';
import type { DbConnection } from '../../db/client.js';
import { esignRequests, ifscDirectory } from '../../db/schema.js';
import { enqueueWebhook } from '../webhooks/service.js';
import { resolveIdentity } from '../../world/identity-graph.js';
import { executeTransfer } from '../../world/clearing-house.js';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function jaroWinklerScore(s1Raw: string, s2Raw: string): number {
  const s1 = s1Raw.trim().toUpperCase();
  const s2 = s2Raw.trim().toUpperCase();
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 100;

  const len1 = s1.length;
  const len2 = s2.length;
  const matchDist = Math.max(Math.floor(Math.max(len1, len2) / 2) - 1, 0);

  const s1Matches = new Array<boolean>(len1).fill(false);
  const s2Matches = new Array<boolean>(len2).fill(false);

  let matches = 0;
  for (let i = 0; i < len1; i++) {
    const start = Math.max(0, i - matchDist);
    const end = Math.min(i + matchDist + 1, len2);
    for (let j = start; j < end; j++) {
      if (s2Matches[j] || s1[i] !== s2[j]) continue;
      s1Matches[i] = true;
      s2Matches[j] = true;
      matches++;
      break;
    }
  }
  if (matches === 0) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < len1; i++) {
    if (!s1Matches[i]) continue;
    while (!s2Matches[k]) k++;
    if (s1[i] !== s2[k]) transpositions++;
    k++;
  }

  const jaro =
    (matches / len1 + matches / len2 + (matches - transpositions / 2) / matches) / 3;

  let prefix = 0;
  for (let i = 0; i < Math.min(4, len1, len2); i++) {
    if (s1[i] === s2[i]) prefix++;
    else break;
  }

  const jw = jaro + prefix * 0.1 * (1 - jaro);
  return Math.round(jw * 100);
}

function getEsignDir(workspaceId?: string): string {
  const base = path.resolve(process.env.ESIGN_DIR || './data/esign');
  const dir = workspaceId ? path.join(base, workspaceId) : base;
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function registerKycRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  // --- PAN Verification ---
  app.post('/api/v2/verify/pan', async (request) => {
    const ws = request.workspace!;
    const body = PanVerifySchema.parse(request.body);
    const pan = body.pan.trim().toUpperCase();

    if (!PAN_REGEX.test(pan)) {
      throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'Invalid PAN format (expected AAAAA9999A)');
    }

    if (ws.worldMode !== 'CLASSIC_STUB') {
      const res = await resolveIdentity(db, ws.id, 'PAN', pan);
      if (res.tier === 'MAGIC_FAULT') {
        if (res.code === 'INVALID_OR_DEACTIVATED') {
          return {
            pan,
            valid: false,
            status: 'INVALID_OR_DEACTIVATED',
            aadhaarSeedingStatus: false,
          };
        }
        if (res.code === 'NAME_MISMATCH_TEST') {
          const registeredName = 'VIKRAMADITYA SHARMA';
          return {
            pan,
            valid: true,
            status: 'VALID',
            registeredName,
            category: 'Individual',
            aadhaarSeedingStatus: true,
            nameMatchScore: body.name ? jaroWinklerScore(body.name, registeredName) : 100,
          };
        }
      } else if (res.tier === 'LIVE_ENTITY') {
        const registeredName = res.customer.fullName.toUpperCase();
        const gstAcc = res.allAccounts.find((a) => a.fiType === 'GST');
        const gstin = (gstAcc?.metadataJson as Record<string, unknown> | undefined)?.gstin;
        return {
          pan,
          valid: true,
          status: 'VALID',
          registeredName,
          category: pan[3] === 'C' ? 'Company' : 'Individual',
          aadhaarSeedingStatus: true,
          nameMatchScore: body.name ? jaroWinklerScore(body.name, registeredName) : 100,
          customerId: res.customer.id,
          ...(typeof gstin === 'string' ? { linkedGstin: gstin } : {}),
        };
      }
    }

    if (/^[A-Z]{5}0000[A-Z]$/.test(pan)) {
      return {
        pan,
        valid: false,
        status: 'INVALID_OR_DEACTIVATED',
        aadhaarSeedingStatus: false,
      };
    }

    if (pan === 'ABCDE9999F') {
      const registeredName = 'VIKRAMADITYA SHARMA';
      return {
        pan,
        valid: true,
        status: 'VALID',
        registeredName,
        category: 'Individual',
        aadhaarSeedingStatus: true,
        nameMatchScore: body.name ? jaroWinklerScore(body.name, registeredName) : 100,
      };
    }

    const registeredName = body.name ? body.name.trim().toUpperCase() : 'AARAV DESHMUKH';
    return {
      pan,
      valid: true,
      status: 'VALID',
      registeredName,
      category: pan[3] === 'C' ? 'Company' : 'Individual',
      aadhaarSeedingStatus: true,
      nameMatchScore: body.name ? jaroWinklerScore(body.name, registeredName) : 100,
    };
  });

  // --- Bank Account Penny-Drop ---
  app.post('/api/v2/verify/bank-account', async (request) => {
    const ws = request.workspace!;
    const body = BankAccountVerifySchema.parse(request.body);
    const ifsc = body.ifsc.trim().toUpperCase();
    const acc = body.accountNumber.trim();

    const ifscRows = await db
      .select()
      .from(ifscDirectory)
      .where(eq(ifscDirectory.ifscCode, ifsc))
      .limit(1);

    if (ifscRows.length === 0) {
      throw new TrestleError(400, ERROR_CODES.INVALID_IFSC, `IFSC code ${ifsc} not found in offline directory`);
    }
    const bank = ifscRows[0];

    if (acc.endsWith('9999')) {
      throw new TrestleError(
        504,
        ERROR_CODES.BENE_BANK_TIMEOUT,
        'Beneficiary bank did not respond in time for penny-drop verification.',
      );
    }

    if (acc.endsWith('0000')) {
      return {
        valid: false,
        status: 'ACCOUNT_CLOSED',
        accountNumber: acc,
        ifsc,
        bankName: bank.bankName,
      };
    }

    const utr = `${Math.floor(100000000000 + Math.random() * 899999999999)}`;

    let beneficiaryName = body.name ? body.name.trim().toUpperCase() : 'AARAV DESHMUKH';
    let resolvedCustomerId: string | undefined;
    if (ws.worldMode !== 'CLASSIC_STUB') {
      const res = await resolveIdentity(db, ws.id, 'ACCOUNT_IFSC', `${acc}:${ifsc}`);
      if (res.tier === 'LIVE_ENTITY') {
        beneficiaryName = res.customer.fullName.toUpperCase();
        resolvedCustomerId = res.customer.id;
        if (res.account) {
          await executeTransfer(db, {
            workspaceId: ws.id,
            rail: 'PENNY_DROP',
            utr,
            source: { type: 'EXTERNAL_WORLD', label: 'Penny Drop Verifier' },
            destination: { type: 'MOCK_ACCOUNT', accountId: res.account.id },
            amountPaise: 100n,
            narrationDebit: `PENNY_DROP/${utr}`,
            narrationCredit: `IMPS/CR/${utr}/TRESTLE PENNY DROP VERIFY`,
          });
        }
      }
    }

    return {
      valid: true,
      status: 'ACCOUNT_VERIFIED',
      accountNumber: acc,
      ifsc,
      bankName: bank.bankName,
      branch: bank.branch,
      beneficiaryName,
      nameMatchScore: body.name ? jaroWinklerScore(body.name, beneficiaryName) : 100,
      amountDeposited: '1.00',
      utr,
      ...(resolvedCustomerId ? { customerId: resolvedCustomerId } : {}),
    };
  });

  // --- GSTIN Verification ---
  app.post('/api/v2/verify/gstin', async (request) => {
    const body = GstinVerifySchema.parse(request.body);
    const gstin = body.gstin.trim().toUpperCase();

    if (!GSTIN_REGEX.test(gstin)) {
      throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'Invalid 15-character GSTIN format');
    }

    if (gstin.endsWith('Z0')) {
      return {
        gstin,
        valid: false,
        status: 'CANCELLED',
        legalName: 'APEX TRADERS PRIVATE LIMITED',
      };
    }

    return {
      gstin,
      valid: true,
      status: 'ACTIVE',
      legalName: 'TRESTLE TECH SOLUTIONS PRIVATE LIMITED',
      tradeName: 'Trestle Technologies',
      constitutionOfBusiness: 'Private Limited Company',
      stateCode: gstin.slice(0, 2),
    };
  });

  // --- Offline IFSC Lookup ---
  app.get<{ Params: { code: string } }>('/api/v2/verify/ifsc/:code', async (request) => {
    const code = request.params.code.trim().toUpperCase();
    const rows = await db
      .select()
      .from(ifscDirectory)
      .where(eq(ifscDirectory.ifscCode, code))
      .limit(1);

    if (rows.length === 0) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, `IFSC ${code} not found`);
    }
    return { ifsc: rows[0] };
  });

  // --- Mock eSign ---
  app.post('/api/v2/esign/requests', async (request, reply) => {
    const ws = request.workspace!;
    let signerName = '';
    let signerEmail: string | null = null;
    let redirectUrl: string | null = null;
    let pdfBuffer: Buffer | null = null;

    if (request.isMultipart()) {
      const parts = request.parts();
      for await (const part of parts) {
        if (part.type === 'file') {
          pdfBuffer = await part.toBuffer();
        } else {
          if (part.fieldname === 'signerName') signerName = String(part.value);
          if (part.fieldname === 'signerEmail') signerEmail = String(part.value) || null;
          if (part.fieldname === 'redirectUrl') redirectUrl = String(part.value) || null;
        }
      }
    } else {
      const body = z
        .object({
          signerName: z.string().min(1),
          signerEmail: z.string().email().optional(),
          redirectUrl: z.string().url().optional(),
          pdfBase64: z.string().min(1),
        })
        .parse(request.body);
      signerName = body.signerName;
      signerEmail = body.signerEmail ?? null;
      redirectUrl = body.redirectUrl ?? null;
      pdfBuffer = Buffer.from(body.pdfBase64, 'base64');
    }

    if (!signerName) {
      throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'signerName is required');
    }
    if (!pdfBuffer || pdfBuffer.length === 0 || pdfBuffer.length > 10 * 1024 * 1024) {
      throw new TrestleError(400, ERROR_CODES.INVALID_PDF, 'PDF must be between 1 byte and 10 MB');
    }
    if (pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new TrestleError(400, ERROR_CODES.INVALID_PDF, 'Uploaded file is not a valid PDF (%PDF- header missing)');
    }

    const id = `esg_${crypto.randomBytes(10).toString('hex')}`;
    const docHash = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
    const sourcePdfPath = path.join(getEsignDir(ws.id), `${id}-orig.pdf`);
    fs.writeFileSync(sourcePdfPath, pdfBuffer);

    const [created] = await db
      .insert(esignRequests)
      .values({
        id,
        workspaceId: ws.id,
        status: 'INITIATED',
        signerName,
        signerEmail,
        redirectUrl,
        sourcePdfPath,
        documentSha256: docHash,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })
      .returning();

    return reply.status(201).send({
      id: created.id,
      status: created.status,
      signerName: created.signerName,
      documentSha256: created.documentSha256,
      hostedEsignUrl: `/sim/esign/${created.id}`,
      createdAt: created.createdAt.toISOString(),
    });
  });

  app.get('/api/v2/esign/requests', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(esignRequests)
      .where(eq(esignRequests.workspaceId, ws.id))
      .orderBy(desc(esignRequests.createdAt));
    return { requests: rows };
  });

  app.get<{ Params: { id: string } }>('/api/v2/esign/requests/:id', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(esignRequests)
      .where(and(eq(esignRequests.id, request.params.id), eq(esignRequests.workspaceId, ws.id)))
      .limit(1);
    if (rows.length === 0) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'eSign request not found');
    return { request: rows[0] };
  });

  app.get<{ Params: { id: string } }>('/api/v2/esign/requests/:id/source-pdf', async (request, reply) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(esignRequests)
      .where(and(eq(esignRequests.id, request.params.id), eq(esignRequests.workspaceId, ws.id)))
      .limit(1);
    if (rows.length === 0) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'eSign request not found');
    const bytes = fs.readFileSync(rows[0].sourcePdfPath);
    return reply.type('application/pdf').send(bytes);
  });

  app.post<{ Params: { id: string } }>('/api/v2/sim/esign/:id/complete', async (request) => {
    const ws = request.workspace!;
    const body = z
      .object({
        action: z.enum(['SIGN', 'REJECT']).default('SIGN'),
        vidToken: z.string().default('SIM-VID-0001'),
        otp: z.string().optional(),
      })
      .parse(request.body);

    const rows = await db
      .select()
      .from(esignRequests)
      .where(and(eq(esignRequests.id, request.params.id), eq(esignRequests.workspaceId, ws.id)))
      .limit(1);

    if (rows.length === 0) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'eSign request not found');
    const reqRow = rows[0];

    if (body.action === 'REJECT') {
      const [updated] = await db
        .update(esignRequests)
        .set({ status: 'REJECTED', completedAt: new Date() })
        .where(eq(esignRequests.id, reqRow.id))
        .returning();
      return { request: updated };
    }

    if (body.otp !== '123456') {
      throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'Invalid sandbox OTP (expected 123456)');
    }

    const sourceBytes = fs.readFileSync(reqRow.sourcePdfPath);
    const pdfDoc = await PDFDocument.load(sourceBytes);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

    const page = pdfDoc.addPage([595.28, 841.89]); // A4
    const auditCertId = `CERT-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const signedAt = new Date().toISOString();

    page.drawRectangle({
      x: 40,
      y: 520,
      width: 515,
      height: 270,
      borderColor: rgb(0.1, 0.35, 0.65),
      borderWidth: 2,
      color: rgb(0.96, 0.98, 1),
    });

    page.drawText('Trestle Simulated eSign Audit Certificate & Signature Block', {
      x: 56,
      y: 755,
      size: 14,
      font: fontBold,
      color: rgb(0.08, 0.25, 0.5),
    });

    const lines = [
      `Certificate ID   : ${auditCertId}`,
      `eSign Request ID : ${reqRow.id}`,
      `Signer Name      : ${reqRow.signerName}`,
      `Signer Email     : ${reqRow.signerEmail || 'N/A'}`,
      `Sandbox VID      : ${body.vidToken}`,
      `Document SHA-256 : ${reqRow.documentSha256}`,
      `Signed Timestamp : ${signedAt}`,
      `Verification     : SIMULATED AADHAAR OTP (100% OFFLINE)`,
    ];

    lines.forEach((line, idx) => {
      page.drawText(line, {
        x: 56,
        y: 720 - idx * 22,
        size: 10.5,
        font: fontReg,
        color: rgb(0.15, 0.15, 0.2),
      });
    });

    const signedBytes = await pdfDoc.save();
    const signedPdfPath = path.join(getEsignDir(ws.id), `${reqRow.id}-signed.pdf`);
    fs.writeFileSync(signedPdfPath, signedBytes);

    const [updated] = await db
      .update(esignRequests)
      .set({
        status: 'SIGNED',
        signedPdfPath,
        auditCertificateId: auditCertId,
        completedAt: new Date(),
      })
      .where(eq(esignRequests.id, reqRow.id))
      .returning();

    await enqueueWebhook(db, ws, 'ESIGN_COMPLETED', {
      esignRequestId: updated.id,
      status: updated.status,
      auditCertificateId: auditCertId,
      signedPdfUrl: `/api/v2/esign/requests/${updated.id}/signed-pdf`,
    });

    return {
      request: updated,
      signedPdfUrl: `/api/v2/esign/requests/${updated.id}/signed-pdf`,
    };
  });

  app.get<{ Params: { id: string } }>('/api/v2/esign/requests/:id/signed-pdf', async (request, reply) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(esignRequests)
      .where(and(eq(esignRequests.id, request.params.id), eq(esignRequests.workspaceId, ws.id)))
      .limit(1);

    if (rows.length === 0 || !rows[0].signedPdfPath) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Signed PDF not available');
    }
    const bytes = fs.readFileSync(rows[0].signedPdfPath);
    return reply
      .header('content-disposition', `attachment; filename="${rows[0].id}-signed.pdf"`)
      .type('application/pdf')
      .send(bytes);
  });
}
