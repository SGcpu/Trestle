import { EventEmitter } from 'node:events';

export type StreamEventType =
  | 'api.request'
  | 'webhook.delivery'
  | 'webhook.sink'
  | 'object.transition'
  | 'topology.pulse'
  | 'world.causal_event'
  | 'mcp.tool_call';

export interface StreamEvent {
  type: StreamEventType;
  timestamp: string;
  data: Record<string, unknown>;
}

class ObservabilityHub extends EventEmitter {
  emitEvent(type: StreamEventType, data: Record<string, unknown>): void {
    const evt: StreamEvent = {
      type,
      timestamp: new Date().toISOString(),
      data,
    };
    this.emit('event', evt);
  }
}

export const observabilityHub = new ObservabilityHub();
observabilityHub.setMaxListeners(100);

export function extractResourceId(path: string, responseBodyText?: string | null): string | null {
  const pathMatch = path.match(/\b((?:cns|fis|ses|qr|pay|rpd|mnd|esg|bill|dl|ref|pout|enm|prs|bur)_[a-zA-Z0-9]+)\b/);
  if (pathMatch) return pathMatch[1];

  if (responseBodyText) {
    const bodyMatch = responseBodyText.match(/"(?:id|sessionId|consentId|paymentId|qrId|mandateId|reportId)"\s*:\s*"((?:cns|fis|ses|qr|pay|rpd|mnd|esg|bill|dl|ref|pout|enm|prs|bur)_[a-zA-Z0-9]+)"/);
    if (bodyMatch) return bodyMatch[1];
  }
  return null;
}

export function inferRailFromPath(path: string): string {
  if (path.includes('/payouts')) return 'PAYOUTS';
  if (path.includes('/enach')) return 'ENACH';
  if (path.includes('/bureau')) return 'BUREAU';
  if (path.includes('/consents') || path.includes('/sessions') || path.includes('/fip/')) return 'AA';
  if (path.includes('/payments') || path.includes('/mandates') || path.includes('/upi') || path.includes('/settlements')) return 'UPI';
  if (path.includes('/verify') || path.includes('/esign') || path.includes('/digilocker')) return 'KYC';
  if (path.includes('/bbps')) return 'BBPS';
  if (path.includes('/webhooks')) return 'WEBHOOK';
  return 'GATEWAY';
}
