import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface ApprovalRecord {
  id: string;
  status: ApprovalStatus;
  /** SHA-256 of the plan the human reviewed; an edited plan never matches. */
  planHash: string;
  summary: string;
  createdAt: string;
  decidedAt?: string;
}

export function hashPlan(plan: unknown): string {
  return createHash("sha256").update(JSON.stringify(plan)).digest("hex");
}

/** File-based approvals: the server writes a request, a human decides with `egress-mcp approve <id>`. */
export class ApprovalStore {
  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true });
  }

  private file(id: string) {
    if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error("invalid approval id");
    return join(this.dir, `${id}.json`);
  }

  get(id: string): ApprovalRecord | undefined {
    const f = this.file(id);
    return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as ApprovalRecord) : undefined;
  }

  request(id: string, planHash: string, summary: string): ApprovalRecord {
    const existing = this.get(id);
    if (existing) return existing;
    const rec: ApprovalRecord = { id, status: "pending", planHash, summary, createdAt: new Date().toISOString() };
    writeFileSync(this.file(id), JSON.stringify(rec, null, 2));
    return rec;
  }

  decide(id: string, status: "approved" | "rejected"): ApprovalRecord {
    const rec = this.get(id);
    if (!rec) throw new Error(`no approval request ${id}`);
    if (rec.status !== "pending") throw new Error(`approval ${id} is already ${rec.status}`);
    const next = { ...rec, status, decidedAt: new Date().toISOString() };
    writeFileSync(this.file(id), JSON.stringify(next, null, 2));
    return next;
  }

  list(): ApprovalRecord[] {
    return readdirSync(this.dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(join(this.dir, f), "utf8")) as ApprovalRecord);
  }
}
