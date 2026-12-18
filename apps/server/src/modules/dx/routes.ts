import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
  DEFAULT_WEBHOOK_SECRET,
} from '../../db/seed.js';
import { buildOpenApiSpec } from './openapi.js';

function getBaseUrl(request: FastifyRequest): string {
  const proto = (request.headers['x-forwarded-proto'] as string) || 'http';
  const host = request.headers.host || 'localhost:4000';
  return `${proto}://${host}`;
}

async function forwardAlias(
  app: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
  targetPath: string,
) {
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(request.headers)) {
    if (k.toLowerCase() === 'content-length' || k.toLowerCase() === 'host') continue;
    if (typeof v === 'string') headers[k] = v;
    else if (Array.isArray(v)) headers[k] = v.join(', ');
  }

  const queryIdx = request.url.indexOf('?');
  const qs = queryIdx >= 0 ? request.url.slice(queryIdx) : '';

  const res = await app.inject({
    method: request.method as 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: `${targetPath}${qs}`,
    headers,
    payload:
      request.method === 'GET' || request.method === 'HEAD'
        ? undefined
        : Buffer.isBuffer(request.rawBody)
          ? request.rawBody
          : (request.body as Record<string, unknown> | string | undefined),
  });

  for (const [k, v] of Object.entries(res.headers)) {
    if (k.toLowerCase() === 'content-length' || k.toLowerCase() === 'transfer-encoding') continue;
    if (v !== undefined) reply.header(k, v);
  }
  return reply.status(res.statusCode).send(res.rawPayload);
}

export function registerDxRoutes(app: FastifyInstance): void {
  // OpenAPI 3.1 Spec
  app.get('/openapi.json', async (request) => {
    return buildOpenApiSpec(getBaseUrl(request));
  });

  // Setu Route Compatibility Aliases
  app.post('/consents', (req, reply) => forwardAlias(app, req, reply, '/api/v2/consents'));
  app.get<{ Params: { id: string } }>('/consents/:id', (req, reply) =>
    forwardAlias(app, req, reply, `/api/v2/consents/${req.params.id}`),
  );
  app.post('/sessions', (req, reply) => forwardAlias(app, req, reply, '/api/v2/sessions'));
  app.get<{ Params: { id: string } }>('/sessions/:id', (req, reply) =>
    forwardAlias(app, req, reply, `/api/v2/sessions/${req.params.id}`),
  );
  app.post('/api/verify/pan', (req, reply) => forwardAlias(app, req, reply, '/api/v2/verify/pan'));
  app.post('/api/verify/ban', (req, reply) =>
    forwardAlias(app, req, reply, '/api/v2/verify/bank-account'),
  );
  app.post('/api/verify/ban/reverse', (req, reply) =>
    forwardAlias(app, req, reply, '/api/v2/verify/reverse-penny-drop'),
  );

  // Downloadable TypeScript Starter SDK
  app.get('/api/v2/sdk/typescript', async (request, reply) => {
    const ws = request.workspace!;
    const baseUrl = getBaseUrl(request);
    const code = `/**
 * OpenSetu Zero-Dependency TypeScript Client
 * Generated for workspace: ${ws.id}
 */
import crypto from 'node:crypto';

export interface OpenSetuConfig {
  baseUrl?: string;
  clientId?: string;
  clientSecret?: string;
  productInstanceId?: string;
  webhookSecret?: string;
}

export class OpenSetuClient {
  private baseUrl: string;
  private clientId: string;
  private clientSecret: string;
  private productInstanceId: string;
  private webhookSecret: string;

  constructor(config: OpenSetuConfig = {}) {
    this.baseUrl = (config.baseUrl ?? '${baseUrl}').replace(/\\/$/, '');
    this.clientId = config.clientId ?? '${ws.clientId}';
    this.clientSecret = config.clientSecret ?? '${DEFAULT_CLIENT_SECRET}';
    this.productInstanceId = config.productInstanceId ?? '${ws.productInstanceId}';
    this.webhookSecret = config.webhookSecret ?? '${ws.webhookSecret}';
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(\`\${this.baseUrl}\${path}\`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': this.clientId,
        'x-client-secret': this.clientSecret,
        'x-product-instance-id': this.productInstanceId,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || \`HTTP \${res.status}\`);
    return data as T;
  }

  createConsent(input: {
    vua: string;
    fiTypes: string[];
    purpose: { code: string; text: string };
    dataRange: { from: string; to: string };
  }) {
    return this.request('POST', '/api/v2/consents', input);
  }

  createSession(input: { consentId: string; KeyMaterial?: Record<string, unknown> }) {
    return this.request('POST', '/api/v2/sessions', input);
  }

  createUpiQr(input: { payeeVpa: string; payeeName: string; amount?: string; qrType?: 'DYNAMIC' | 'STATIC' }) {
    return this.request('POST', '/api/v2/payments/qr', input);
  }

  initiateReversePennyDrop(input: { expectedName?: string; expiryMinutes?: number } = {}) {
    return this.request('POST', '/api/v2/verify/reverse-penny-drop', input);
  }

  verifyPan(pan: string, name?: string) {
    return this.request('POST', '/api/v2/verify/pan', { pan, name });
  }

  createPayout(input: {
    mode: 'IMPS' | 'NEFT' | 'RTGS' | 'UPI';
    amountInr: string;
    contact: { name: string; contactType?: string };
    fundAccount: { accountType: 'bank_account' | 'vpa'; bankAccountNumber?: string; bankIfsc?: string; vpaAddress?: string };
  }) {
    return this.request('POST', '/api/v2/payouts', input);
  }

  pullBureauReport(input: {
    bureau: 'CIBIL' | 'EXPERIAN' | 'CRIF';
    pan: string;
    consent: { purpose: string; consentText: string; consentTimestamp: string };
  }) {
    return this.request('POST', '/api/v2/bureau/report', input);
  }

  exportSnapshot() {
    return this.request('GET', '/api/v2/snapshots/export');
  }

  verifyWebhookSignature(timestamp: string, rawBody: string, signature: string): boolean {
    const expected = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(\`\${timestamp}.\${rawBody}\`)
      .digest('hex');
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  }

  decryptRebitFI(params: {
    encryptedBase64: string;
    fiuPrivateKeyPkcs8B64: string;
    fipPublicKeySpkiB64: string;
    fipNonceB64: string;
    fiuNonceB64: string;
  }): unknown {
    const priv = crypto.createPrivateKey({ key: Buffer.from(params.fiuPrivateKeyPkcs8B64, 'base64'), format: 'der', type: 'pkcs8' });
    const pub = crypto.createPublicKey({ key: Buffer.from(params.fipPublicKeySpkiB64, 'base64'), format: 'der', type: 'spki' });
    const shared = crypto.diffieHellman({ privateKey: priv, publicKey: pub });
    const n1 = Buffer.from(params.fipNonceB64, 'base64');
    const n2 = Buffer.from(params.fiuNonceB64, 'base64');
    const xored = Buffer.alloc(32);
    for (let i = 0; i < 32; i++) xored[i] = n1[i] ^ n2[i];
    const key = Buffer.from(crypto.hkdfSync('sha256', shared, xored.subarray(0, 20), Buffer.alloc(0), 32));
    const combined = Buffer.from(params.encryptedBase64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, xored.subarray(20, 32));
    decipher.setAuthTag(combined.subarray(combined.length - 16));
    const pt = Buffer.concat([decipher.update(combined.subarray(0, combined.length - 16)), decipher.final()]);
    return JSON.parse(pt.toString('utf8'));
  }
}
`;
    return reply
      .header('content-disposition', 'attachment; filename="opensetu-client.ts"')
      .type('text/typescript; charset=utf-8')
      .send(code);
  });

  // Downloadable Python Starter SDK
  app.get('/api/v2/sdk/python', async (request, reply) => {
    const ws = request.workspace!;
    const baseUrl = getBaseUrl(request);
    const code = `"""
OpenSetu Python Client
Generated for workspace: ${ws.id}
Requires: pip install requests
"""
import hmac
import hashlib
import requests


class OpenSetuClient:
    def __init__(
        self,
        base_url: str = "${baseUrl}",
        client_id: str = "${ws.clientId}",
        client_secret: str = "${DEFAULT_CLIENT_SECRET}",
        product_instance_id: str = "${ws.productInstanceId}",
        webhook_secret: str = "${ws.webhookSecret}",
    ):
        self.base_url = base_url.rstrip("/")
        self.headers = {
            "Content-Type": "application/json",
            "x-client-id": client_id,
            "x-client-secret": client_secret,
            "x-product-instance-id": product_instance_id,
        }
        self.webhook_secret = webhook_secret

    def _req(self, method: str, path: string, json_body=None):
        resp = requests.request(method, f"{self.base_url}{path}", headers=self.headers, json=json_body, timeout=15)
        resp.raise_for_status()
        return resp.json()

    def create_consent(self, vua: str, fi_types: list, purpose: dict, data_range: dict):
        return self._req("POST", "/api/v2/consents", {
            "vua": vua,
            "fiTypes": fi_types,
            "purpose": purpose,
            "dataRange": data_range,
        })

    def create_session(self, consent_id: str, key_material: dict = None):
        payload = {"consentId": consent_id}
        if key_material:
            payload["KeyMaterial"] = key_material
        return self._req("POST", "/api/v2/sessions", payload)

    def create_upi_qr(self, payee_vpa: str, payee_name: str, amount: str, qr_type: str = "DYNAMIC"):
        return self._req("POST", "/api/v2/payments/qr", {
            "payeeVpa": payee_vpa,
            "payeeName": payee_name,
            "amount": amount,
            "qrType": qr_type,
        })

    def initiate_reverse_penny_drop(self, expected_name: str = None, expiry_minutes: int = 10):
        return self._req("POST", "/api/v2/verify/reverse-penny-drop", {
            "expectedName": expected_name,
            "expiryMinutes": expiry_minutes,
        })

    def verify_pan(self, pan: str, name: str = None):
        return self._req("POST", "/api/v2/verify/pan", {"pan": pan, "name": name})

    def create_payout(self, mode: str, amount_inr: str, contact: dict, fund_account: dict):
        return self._req("POST", "/api/v2/payouts", {
            "mode": mode,
            "amountInr": amount_inr,
            "contact": contact,
            "fundAccount": fund_account,
        })

    def pull_bureau_report(self, bureau: str, pan: str, consent: dict):
        return self._req("POST", "/api/v2/bureau/report", {
            "bureau": bureau,
            "pan": pan,
            "consent": consent,
        })

    def export_snapshot(self):
        return self._req("GET", "/api/v2/snapshots/export")

    def verify_webhook_signature(self, timestamp: str, raw_body: str, signature: str) -> bool:
        expected = hmac.new(
            self.webhook_secret.encode("utf-8"),
            f"{timestamp}.{raw_body}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(expected, signature)
`;
    return reply
      .header('content-disposition', 'attachment; filename="opensetu_client.py"')
      .type('text/x-python; charset=utf-8')
      .send(code);
  });

  // Copy-ready .env.opensetu
  app.get('/api/v2/sdk/env', async (request, reply) => {
    const ws = request.workspace!;
    const baseUrl = getBaseUrl(request);
    const envText = `OPENSETU_BASE_URL=${baseUrl}
OPENSETU_CLIENT_ID=${ws.clientId || DEFAULT_CLIENT_ID}
OPENSETU_CLIENT_SECRET=${DEFAULT_CLIENT_SECRET}
OPENSETU_PRODUCT_INSTANCE_ID=${ws.productInstanceId || DEFAULT_PRODUCT_INSTANCE_ID}
OPENSETU_WEBHOOK_SECRET=${ws.webhookSecret || DEFAULT_WEBHOOK_SECRET}
`;
    return reply.type('text/plain; charset=utf-8').send(envText);
  });
}
