import { createHmac, timingSafeEqual } from "node:crypto";
import type { ApprovalRecord } from "./approval.js";

export interface WebhookConfig {
  /** Receives the approval request as a signed POST. */
  url: string;
  /** Polled for the decision; `{id}` is replaced by the approval id. */
  decisionUrl: string;
  secret: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export interface WebhookDecision {
  decision: "approved" | "rejected";
  approver?: string;
}

const SIGNATURE = "egress-signature";

/**
 * `t=<unix seconds>, v1=<hex HMAC-SHA256>` over `<t>.<kind>.<body>`. The kind keeps a request the server
 * signed from being sent back to it as a decision.
 */
export function signWebhook(secret: string, kind: "request" | "decision", body: string, now: Date = new Date()): string {
  const t = Math.floor(now.getTime() / 1000);
  return `t=${t}, v1=${createHmac("sha256", secret).update(`${t}.${kind}.${body}`).digest("hex")}`;
}

export function verifyWebhook(secret: string, kind: "request" | "decision", body: string, header: string | null | undefined): boolean {
  const m = /^t=(\d+),\s*v1=([0-9a-f]{64})$/.exec(header ?? "");
  if (!m) return false;
  const want = createHmac("sha256", secret).update(`${m[1]}.${kind}.${body}`).digest();
  return timingSafeEqual(want, Buffer.from(m[2] as string, "hex"));
}

/** Sends approval requests to a URL and reads signed decisions back. It never decides anything itself. */
export class ApprovalWebhook {
  constructor(private readonly c: WebhookConfig) {
    if (c.secret.length < 32) throw new Error("EGRESS_APPROVAL_SECRET must be at least 32 characters");
  }

  private send(url: string, init: RequestInit) {
    return (this.c.fetch ?? fetch)(url, { ...init, redirect: "error", signal: AbortSignal.timeout(this.c.timeoutMs ?? 10_000) });
  }

  async notify(payload: Record<string, unknown>): Promise<void> {
    const body = JSON.stringify(payload);
    const res = await this.send(this.c.url, {
      method: "POST",
      headers: { "content-type": "application/json", [SIGNATURE]: signWebhook(this.c.secret, "request", body) },
      body,
    });
    await res.body?.cancel();
    if (!res.ok) throw new Error(`approval webhook answered HTTP ${res.status}`);
  }

  /** The signed decision, or undefined while there is none (HTTP 202, 204 or 404). */
  async decision(rec: ApprovalRecord): Promise<WebhookDecision | undefined> {
    const res = await this.send(this.c.decisionUrl.replaceAll("{id}", encodeURIComponent(rec.id)), {
      headers: { accept: "application/json" },
    });
    const body = await res.text();
    if ([202, 204, 404].includes(res.status)) return undefined;
    if (!res.ok) throw new Error(`approval webhook answered HTTP ${res.status}`);
    if (!verifyWebhook(this.c.secret, "decision", body, res.headers.get(SIGNATURE))) {
      throw new Error("the approval decision is not signed with EGRESS_APPROVAL_SECRET");
    }
    const d = JSON.parse(body) as { id?: unknown; planHash?: unknown; decision?: unknown; approver?: unknown };
    if (d.id !== rec.id || d.planHash !== rec.planHash) throw new Error("the approval decision is for another plan");
    if (d.decision !== "approved" && d.decision !== "rejected") throw new Error("the approval decision must be approved or rejected");
    return { decision: d.decision, approver: typeof d.approver === "string" ? d.approver.slice(0, 200) : undefined };
  }
}
