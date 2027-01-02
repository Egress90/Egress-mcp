// A whole session on your own machine: an agent pays, asks for too much, and waits for a person.
// The anchor and Horizon are the stand-ins that the tests use. Run it with: npm run demo
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { keypairSigner } from "@egress90/sdk";
import { EgressService, createServer, parsePolicy } from "../src/index.js";
import { startMockAnchor } from "../test/anchor.js";
import { startHorizonStub } from "../test/horizon.js";

const anchor = await startMockAnchor();
const horizon = await startHorizonStub();
const stateDir = mkdtempSync(join(tmpdir(), "egress-demo-"));

const policy = parsePolicy(`
network: { passphrase: "${Networks.TESTNET}", horizonUrl: "${horizon.url}" }
anchors:
  - domain: "${anchor.host}"
    asset: { code: USDC }
limits:
  perPayout: { USDC: "500" }
  daily: { USDC: "1000" }
  approvalAbove: { USDC: "200" }
receivers:
  - id: acme
    label: Acme Supplies Ltd
    anchor: "${anchor.host}"
    fields: { first_name: Acme, email_address: ap@example.com }
`);
const service = new EgressService({ policy, signer: keypairSigner(Keypair.random()), stateDir });

const [serverSide, agentSide] = InMemoryTransport.createLinkedPair();
await createServer(service).connect(serverSide);
const agent = new Client({ name: "demo-agent", version: "0" });
await agent.connect(agentSide);

async function tool(name: string, args: Record<string, unknown>) {
  const r = (await agent.callTool({ name, arguments: args })) as { content: { text: string }[] };
  return JSON.parse(r.content[0]?.text ?? "{}");
}
const prepare = (receiverId: string, amount: string) => tool("egress_prepare_payout", { anchor: anchor.host, receiverId, amount });
const say = (who: string, what: string) => console.log(`${who.padEnd(8)}${what}`);

say("agent", "pay acme 50 USDC");
const small = await prepare("acme", "50");
const paid = await tool("egress_execute_payout", { planId: small.planId });
say("server", `${paid.status}, transaction ${paid.transactionId}`);
const status = await tool("egress_payout_status", { transactionId: paid.transactionId });
say("anchor", status.transaction.status);

say("agent", "pay acme 600 USDC");
say("server", `refused: ${(await prepare("acme", "600")).reasons.join("; ")}`);

say("agent", "pay someone-else 50 USDC");
say("server", `refused: ${(await prepare("someone-else", "50")).reasons.join("; ")}`);

say("agent", "pay acme 300 USDC");
const large = await prepare("acme", "300");
say("server", (await tool("egress_execute_payout", { planId: large.planId })).status);
service.approvals.decide(large.planId, "approved"); // what `egress-mcp approve <id>` does
say("person", "approves it on the command line");
say("server", (await tool("egress_execute_payout", { planId: large.planId })).status);

const log = service.audit.entries().map((e) => e.type);
const check = service.audit.verify();
say("log", `${log.length} lines, chain ${check.ok ? "intact" : "broken"}`);
for (const type of log) say("", type);

await agent.close();
await anchor.close();
await horizon.close();
rmSync(stateDir, { recursive: true });
