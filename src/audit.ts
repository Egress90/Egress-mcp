import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { redact } from "@egress90/sdk";
import { withLock } from "./lock.js";
import { toStroops } from "./money.js";

export interface AuditEntry {
  ts: string;
  type: string;
  /** SHA-256 of the line before this one, or 64 zeros for the first line. */
  prev?: string;
  /** SHA-256 of this entry without the `hash` field. */
  hash?: string;
  [key: string]: unknown;
}

export interface ChainReport {
  ok: boolean;
  /** Lines in the file. */
  lines: number;
  /** Lines covered by the chain. Lines written before hashing was added are not. */
  hashed: number;
  /** Hash of the last line. Store it elsewhere to detect a log whose end was cut off. */
  head?: string;
  brokenLine?: number;
  reason?: string;
}

export interface SpentOptions {
  /** Count only payouts to this receiver. */
  receiverId?: string;
  /** Measure `daily` over the last 24 hours and not since 00:00 UTC. */
  rolling?: boolean;
}

const START = "0".repeat(64);
const DAY_MS = 86_400_000;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Append-only JSON Lines log. Entries are redacted, then chained by hash, before they are written. */
export class AuditLog {
  constructor(readonly path: string) {
    mkdirSync(dirname(path), { recursive: true });
  }

  private lines(): string[] {
    return existsSync(this.path) ? readFileSync(this.path, "utf8").split("\n").filter(Boolean) : [];
  }

  /** What the next entry stores as `prev`. */
  private static link(line: string | undefined): string {
    if (line === undefined) return START;
    try {
      const hash = (JSON.parse(line) as AuditEntry).hash;
      if (typeof hash === "string") return hash;
    } catch {
      /* chain over the raw text of a damaged or unhashed line */
    }
    return sha256(line);
  }

  append(type: string, data: Record<string, unknown> = {}, now: Date = new Date()): void {
    withLock(`${this.path}.lock`, () => {
      const prev = AuditLog.link(this.lines().at(-1));
      const entry = JSON.parse(redact(JSON.stringify({ ...data, ts: now.toISOString(), type, prev }))) as AuditEntry;
      entry.hash = sha256(JSON.stringify(entry));
      appendFileSync(this.path, JSON.stringify(entry) + "\n", { flag: "a" });
    });
  }

  entries(): AuditEntry[] {
    return this.lines().map((l, i) => {
      try {
        return JSON.parse(l) as AuditEntry;
      } catch (e) {
        // The caps are counted from this file, so an unreadable line must stop payouts and not be skipped.
        throw new Error(`audit log line ${i + 1} is not valid JSON; run: egress-mcp audit verify`, { cause: e });
      }
    });
  }

  /** Re-compute the hash chain and report the first line that does not fit. */
  verify(): ChainReport {
    const lines = this.lines();
    let hashed = 0;
    const broken = (i: number, reason: string): ChainReport => ({ ok: false, lines: lines.length, hashed, brokenLine: i + 1, reason });
    for (const [i, line] of lines.entries()) {
      let e: AuditEntry;
      try {
        e = JSON.parse(line) as AuditEntry;
      } catch {
        return broken(i, "the line is not valid JSON");
      }
      const { hash, ...rest } = e;
      if (hash === undefined) {
        if (hashed > 0) return broken(i, "the line has no hash although earlier lines do");
        continue;
      }
      if (sha256(JSON.stringify(rest)) !== hash) return broken(i, "the line was changed after it was written");
      if (e.prev !== AuditLog.link(lines[i - 1])) return broken(i, "the line before it was changed, moved or removed");
      hashed++;
    }
    return { ok: true, lines: lines.length, hashed, head: hashed ? AuditLog.link(lines.at(-1)) : undefined };
  }

  /** Stroops the anchor has given back for a payout, as last recorded. */
  refunded(anchor: string, transactionId: string, entries = this.entries()): bigint {
    let max = 0n;
    for (const e of entries) {
      if (e.type !== "payout_refunded" || e.anchor !== anchor || e.transactionId !== transactionId) continue;
      const v = toStroops(String(e.amount));
      if (v > max) max = v;
    }
    return max;
  }

  /**
   * Stroops submitted in `assetCode`, less what was refunded. `monthly` counts since the start of the UTC
   * month; `daily` since the start of the UTC day, or over the last 24 hours with `rolling`. A refund
   * lowers the window in which the payout was made, not the one in which the refund was seen.
   */
  spent(assetCode: string, now: Date = new Date(), o: SpentOptions = {}) {
    const dayStart = o.rolling
      ? now.getTime() - DAY_MS + 1
      : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const entries = this.entries();
    let daily = 0n;
    let monthly = 0n;
    for (const e of entries) {
      if (e.type !== "payout_submitted" || e.assetCode !== assetCode) continue;
      if (o.receiverId !== undefined && e.receiverId !== o.receiverId) continue;
      const t = Date.parse(e.ts);
      if (t < monthStart && t < dayStart) continue;
      const sent = toStroops(String(e.amount));
      const back = this.refunded(String(e.anchor), String(e.transactionId), entries);
      const net = back >= sent ? 0n : sent - back;
      if (t >= monthStart) monthly += net;
      if (t >= dayStart) daily += net;
    }
    return { daily, monthly };
  }
}
