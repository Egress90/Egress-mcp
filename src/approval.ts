import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { withLock } from "./lock.js";

export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired";

export interface ApprovalRecord {
  id: string;
  status: ApprovalStatus;
  /** SHA-256 of the plan the human reviewed; an edited plan never matches. */
  planHash: string;
  summary: string;
  createdAt: string;
  /** After this time a pending request can no longer be approved. Absent when no timeout is set. */
  expiresAt?: string;
  decidedAt?: string;
  /** Where the decision came from. */
  decidedVia?: "cli" | "webhook";
  /** Name the webhook gave for the person who decided. */
  approver?: string;
  /** When the webhook accepted the request. Absent until it has. */
  notifiedAt?: string;
}

export function hashPlan(plan: unknown): string {
  return createHash("sha256").update(JSON.stringify(plan)).digest("hex");
}

/** Approvals as files: the server writes a request, a human decides with the command line or a webhook. */
export class ApprovalStore {
  constructor(
    readonly dir: string,
    private readonly now: () => Date = () => new Date(),
  ) {
    mkdirSync(dir, { recursive: true });
  }

  private file(id: string) {
    if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error("invalid approval id");
    return join(this.dir, `${id}.json`);
  }

  private update(id: string, change: (rec: ApprovalRecord) => ApprovalRecord): ApprovalRecord {
    const f = this.file(id);
    return withLock(`${f}.lock`, () => {
      if (!existsSync(f)) throw new Error(`no approval request ${id}`);
      const next = change(JSON.parse(readFileSync(f, "utf8")) as ApprovalRecord);
      writeFileSync(f, JSON.stringify(next, null, 2));
      return next;
    });
  }

  private overdue(rec: ApprovalRecord) {
    return rec.status === "pending" && rec.expiresAt !== undefined && this.now() >= new Date(rec.expiresAt);
  }

  /** The record, with an overdue pending request shown as `expired`. */
  get(id: string): ApprovalRecord | undefined {
    const f = this.file(id);
    if (!existsSync(f)) return undefined;
    const rec = JSON.parse(readFileSync(f, "utf8")) as ApprovalRecord;
    return this.overdue(rec) ? { ...rec, status: "expired" } : rec;
  }

  request(id: string, planHash: string, summary: string, timeoutMinutes?: number): ApprovalRecord {
    const existing = this.get(id);
    if (existing) return existing;
    const created = this.now();
    const rec: ApprovalRecord = {
      id,
      status: "pending",
      planHash,
      summary,
      createdAt: created.toISOString(),
      expiresAt: timeoutMinutes === undefined ? undefined : new Date(created.getTime() + timeoutMinutes * 60_000).toISOString(),
    };
    writeFileSync(this.file(id), JSON.stringify(rec, null, 2), { flag: "wx" });
    return rec;
  }

  markNotified(id: string): ApprovalRecord {
    return this.update(id, (rec) => ({ ...rec, notifiedAt: this.now().toISOString() }));
  }

  decide(
    id: string,
    status: "approved" | "rejected",
    by: { via: "cli" | "webhook"; approver?: string } = { via: "cli" },
  ): ApprovalRecord {
    return this.update(id, (rec) => {
      if (rec.status !== "pending") throw new Error(`approval ${id} is already ${rec.status}`);
      if (this.overdue(rec)) throw new Error(`approval ${id} expired at ${rec.expiresAt}; prepare a new payout`);
      return { ...rec, status, decidedAt: this.now().toISOString(), decidedVia: by.via, approver: by.approver };
    });
  }

  list(): ApprovalRecord[] {
    return readdirSync(this.dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => this.get(f.slice(0, -5)) as ApprovalRecord);
  }
}
