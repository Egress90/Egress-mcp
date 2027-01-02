#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { redact } from "@egress90/sdk";
import { ApprovalStore } from "./approval.js";
import { AuditLog } from "./audit.js";
import { loadPolicy, type Policy } from "./policy.js";
import { createServer } from "./server.js";
import { EgressService } from "./service.js";
import { loadSigner } from "./signer.js";

const USAGE = `Usage: egress-mcp <command>

  serve                                          run the MCP server on stdio (default)
  approvals                                      list approval requests
  approve <id> | reject <id>                     decide on a payout
  customer update <receiverId> <transactionId>   send customer fields the anchor asked for
  audit verify [--head <hash>]                   check the audit log for changes
  policy check                                   check the policy file and print the caps

Environment: EGRESS_POLICY, EGRESS_SENDER_SECRET or EGRESS_SIGNER_MODULE,
             EGRESS_APPROVAL_SECRET (with an approval webhook), EGRESS_STATE_DIR (default .egress)`;

class UsageError extends Error {}

const stateDir = process.env.EGRESS_STATE_DIR ?? ".egress";

function policy(): Policy {
  const path = process.env.EGRESS_POLICY;
  if (!path) throw new UsageError("Set EGRESS_POLICY to the path of your policy file (see policy.example.yaml)");
  return loadPolicy(path);
}

async function service(): Promise<EgressService> {
  return new EgressService({
    policy: policy(),
    signer: await loadSigner(),
    stateDir,
    approvalSecret: process.env.EGRESS_APPROVAL_SECRET,
  });
}

async function main(args: string[]): Promise<number> {
  const [cmd = "serve", a, b, c] = args;
  if (cmd === "serve") {
    await createServer(await service()).connect(new StdioServerTransport());
    console.error("egress-mcp ready on stdio");
    return 0;
  }
  if (cmd === "--help" || cmd === "-h" || cmd === "help") {
    console.log(USAGE);
    return 0;
  }
  if (cmd === "approvals") {
    for (const r of new ApprovalStore(`${stateDir}/approvals`).list()) {
      console.log([r.id, r.status, r.summary, r.expiresAt ? `expires ${r.expiresAt}` : ""].filter(Boolean).join("\t"));
    }
    return 0;
  }
  if ((cmd === "approve" || cmd === "reject") && a) {
    const rec = new ApprovalStore(`${stateDir}/approvals`).decide(a, cmd === "approve" ? "approved" : "rejected");
    console.log(`${rec.id}: ${rec.status} (${rec.summary})`);
    return 0;
  }
  if (cmd === "customer" && a === "update" && b && c) {
    const r = await (await service()).updateCustomer(b, c);
    if (r.status === "missing_fields") {
      console.error(`Nothing was sent. Add these fields to receiver ${b} in the policy file:`);
      for (const m of r.missing) console.error(`- ${m.name}${m.description ? `: ${m.description}` : ""}`);
      return 1;
    }
    console.log(r.status === "updated" ? `Sent ${r.fields.join(", ")} for receiver ${b}` : `The anchor asks for nothing more (customer is ${r.customerStatus})`);
    return 0;
  }
  if (cmd === "audit" && a === "verify") {
    const r = new AuditLog(`${stateDir}/audit.jsonl`).verify();
    if (!r.ok) {
      console.error(`BROKEN at line ${r.brokenLine}: ${r.reason}`);
      return 1;
    }
    const want = b === "--head" ? c : undefined;
    if (b === "--head" && !want) throw new UsageError(USAGE);
    if (want && !new AuditLog(`${stateDir}/audit.jsonl`).entries().some((e) => e.hash === want)) {
      console.error(`BROKEN: no line has the hash ${want}, so lines are missing from the end`);
      return 1;
    }
    console.log(`OK: ${r.hashed} of ${r.lines} lines are chained${r.head ? `\nhead ${r.head}` : ""}`);
    return 0;
  }
  if (cmd === "policy" && a === "check") {
    const p = policy();
    console.log(`OK: ${p.anchors.length} anchor(s), ${p.receivers.length} receiver(s)`);
    for (const k of ["perPayout", "daily", "monthly", "approvalAbove"] as const) {
      for (const [code, v] of Object.entries(p.limits?.[k] ?? {})) console.log(`${k}\t${v} ${code}`);
    }
    return 0;
  }
  throw new UsageError(USAGE);
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (e) {
  console.error(redact((e as Error).message));
  process.exitCode = e instanceof UsageError ? 2 : 1;
}
