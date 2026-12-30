import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { redact } from "@egress90/sdk";
import { toStroops } from "./money.js";

export interface AuditEntry {
  ts: string;
  type: string;
  [key: string]: unknown;
}

/** Append-only JSON Lines log. Entries are redacted before they are written. */
export class AuditLog {
  constructor(readonly path: string) {
    mkdirSync(dirname(path), { recursive: true });
  }

  append(type: string, data: Record<string, unknown> = {}, now: Date = new Date()): void {
    const entry: AuditEntry = { ts: now.toISOString(), type, ...data };
    appendFileSync(this.path, redact(JSON.stringify(entry)) + "\n", { flag: "a" });
  }

  entries(): AuditEntry[] {
    if (!existsSync(this.path)) return [];
    return readFileSync(this.path, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as AuditEntry);
  }

  /** Stroops submitted in `assetCode` since the start of the UTC day and month of `now`. */
  spent(assetCode: string, now: Date = new Date()) {
    const dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    let daily = 0n;
    let monthly = 0n;
    for (const e of this.entries()) {
      if (e.type !== "payout_submitted" || e.assetCode !== assetCode) continue;
      const t = Date.parse(e.ts);
      const amt = toStroops(String(e.amount));
      if (t >= monthStart) monthly += amt;
      if (t >= dayStart) daily += amt;
    }
    return { daily, monthly };
  }
}
