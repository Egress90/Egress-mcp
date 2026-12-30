#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadPolicy } from "./policy.js";
import { ApprovalStore } from "./approval.js";
import { signerFromEnv } from "./signer.js";
import { EgressService } from "./service.js";
import { createServer } from "./server.js";

const stateDir = process.env.EGRESS_STATE_DIR ?? ".egress";
const [cmd, arg] = process.argv.slice(2);

function usage(): never {
  console.error("Usage: egress-mcp [serve] | approvals | approve <id> | reject <id>\nEnv: EGRESS_POLICY (path to policy yaml), EGRESS_SENDER_SECRET, EGRESS_STATE_DIR");
  process.exit(2);
}

if (cmd === "approvals" || cmd === "approve" || cmd === "reject") {
  const store = new ApprovalStore(`${stateDir}/approvals`);
  if (cmd === "approvals") {
    for (const r of store.list()) console.log(`${r.id}\t${r.status}\t${r.summary}`);
  } else {
    if (!arg) usage();
    const rec = store.decide(arg, cmd === "approve" ? "approved" : "rejected");
    console.log(`${rec.id}: ${rec.status} (${rec.summary})`);
  }
} else if (cmd === undefined || cmd === "serve") {
  const policyPath = process.env.EGRESS_POLICY;
  if (!policyPath) {
    console.error("Set EGRESS_POLICY to the path of your policy file (see policy.example.yaml)");
    process.exit(2);
  }
  const service = new EgressService({ policy: loadPolicy(policyPath), signer: signerFromEnv(), stateDir });
  await createServer(service).connect(new StdioServerTransport());
  console.error("egress-mcp ready on stdio");
} else {
  usage();
}
