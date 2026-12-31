# Quick start

This page takes you from a clean checkout to a running Egress MCP server in three steps:

1. Build and test both repositories.
2. Watch an agent-style session against a **local** mock anchor (no network).
3. Start the real server over stdio with the example policy against the testnet reference anchor and see its responses.

Everything uses the Stellar testnet or local servers. Never use a mainnet key.

## Prerequisites

- Node.js 22.12 or later recommended (the packages declare `>=20`; their dependencies declare 22.12; see
  [Compatibility](../project/compatibility.md)). The outputs below were captured on Node.js 24.15.0, npm 11.12.1, Windows 11.
- Git.

## 1. Build and test

The server depends on the SDK through `file:../Egress-sdk`, so clone both repositories side by side and build the SDK first.

```sh
git clone https://github.com/Egress90/Egress-sdk
git clone https://github.com/Egress90/Egress-mcp
(cd Egress-sdk && npm ci && npm run build)
cd Egress-mcp
npm ci
npm run build
npm test
```

Expected result of `npm test` (timings vary; the first run can take a while on a busy machine):

```
 Test Files  2 passed (2)
      Tests  19 passed (19)
```

`npm run typecheck` prints only the command echo when it passes. The tests drive the real server through an in-memory MCP
client against a local mock anchor (`stellar.toml`, SEP-10 with real challenge transactions, SEP-12, SEP-31, SEP-38) and a
Horizon stand-in.

## 2. A local session you can read

Save the following as `quickstart-local.ts` in the `Egress-mcp` root. It starts the repository's mock anchor and Horizon
stand-in, writes a small policy, and talks to the server through an in-memory MCP client, the same way an agent host talks to
it over stdio.

```ts
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { keypairSigner } from "@egress90/sdk";
import { EgressService, createServer, parsePolicy } from "./src/index.js";
import { startMockAnchor } from "./test/anchor.js";
import { startHorizonStub } from "./test/horizon.js";

// Local stand-ins for the anchor (stellar.toml, SEP-10, SEP-12, SEP-31) and for Horizon.
const anchor = await startMockAnchor();
const horizon = await startHorizonStub();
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

const stateDir = mkdtempSync(join(tmpdir(), "egress-quickstart-"));
const service = new EgressService({ policy, signer: keypairSigner(Keypair.random()), stateDir });

// Connect an in-memory MCP client to the real server, the way an agent host would over stdio.
const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
await createServer(service).connect(serverSide);
const agent = new Client({ name: "quickstart", version: "0" });
await agent.connect(clientSide);

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = (await agent.callTool({ name, arguments: args })) as { content: { text: string }[] };
  const text = result.content[0]?.text ?? "";
  console.log(`\n${name} ${JSON.stringify(args)}\n${text}`);
  return JSON.parse(text);
}

const prepared = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "50" });
const paid = await call("egress_execute_payout", { planId: prepared.planId });
await call("egress_payout_status", { transactionId: paid.transactionId });
console.log("\naudit events:", service.audit.entries().map((e) => e.type).join(", "));

await agent.close();
await anchor.close();
await horizon.close();
```

The MCP repository does not install `tsx`; use the one in the sibling SDK repository:

```sh
../Egress-sdk/node_modules/.bin/tsx quickstart-local.ts
```

Captured output (the ids, the port and the issuer address are random on each run):

```
egress_prepare_payout {"anchor":"127.0.0.1:57163","receiverId":"acme","amount":"50"}
{
  "planId": "ff891970-933b-4251-b4f4-e3e47055a5c0",
  "allowed": true,
  "requiresApproval": false,
  "reasons": [],
  "plan": {
    "id": "ff891970-933b-4251-b4f4-e3e47055a5c0",
    "createdAt": "2026-12-31T01:00:55.535Z",
    "expiresAt": "2026-12-31T01:30:55.535Z",
    "anchor": "127.0.0.1:57163",
    "receiverId": "acme",
    "assetCode": "USDC",
    "assetIssuer": "GCK5RBNPUIEJ6UFJAE4ANCVHCINIUUUHATXF4EI264SMQOZ6PIHHENZ7",
    "amount": "50",
    "anchorLimits": {
      "min": 1,
      "max": 1000,
      "fee_fixed": 1
    }
  }
}

egress_execute_payout {"planId":"ff891970-933b-4251-b4f4-e3e47055a5c0"}
{
  "status": "submitted",
  "transactionId": "tx-1",
  "stellarTransactionHash": "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
  "amount": "50",
  "assetCode": "USDC"
}

egress_payout_status {"transactionId":"tx-1"}
{
  "transaction": {
    "id": "tx-1",
    "status": "pending_receiver"
  }
}

audit events: payout_prepared, payout_created, payout_submitted, payout_paid, payout_status_checked
```

Reading it: the prepare call checked the policy and the anchor's `/info` (minimum 1, maximum 1000, fixed fee 1), and wrote the
plan. The execute call re-checked the policy, registered the receiver with SEP-12, created the SEP-31 transaction, wrote
`payout_created` and `payout_submitted`, paid on Stellar through the Horizon stand-in (whose answer is the fixed hash of
`f` characters) and wrote `payout_paid`. The status call read the transaction from the anchor.

To see the approval flow, change `amount` to `"300"` (above the `200` threshold): `egress_execute_payout` then returns
`approval_required`, and `approve` has to be run for the plan id before executing again. The
[Guide for business owners](../guides/business-owners.md) walks through that. Delete `quickstart-local.ts` afterwards; it is not
part of the repository.

## 3. Run the real server over stdio

Prepare a policy and the environment. The example policy targets the testnet reference anchor:

```sh
cp policy.example.yaml policy.yaml            # edit anchors, receivers and caps for your case
export EGRESS_POLICY="$PWD/policy.yaml"
export EGRESS_STATE_DIR="$PWD/.egress"
export EGRESS_SENDER_SECRET=S...              # a TESTNET secret key; never a mainnet key
node dist/bin.js
```

The server prints `egress-mcp ready on stdio` to stderr and then waits for an MCP client on standard input. In practice an MCP
host starts it for you; see [Client setup](client-setup.md). To exercise it from a script, this client launches the built
server exactly as a host would and calls three tools (save as `quickstart-stdio.ts` in the `Egress-mcp` root; it uses the
unmodified `policy.example.yaml` and a throwaway key):

```ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Keypair } from "@stellar/stellar-sdk";

// Launch the built server exactly as an MCP host would, with a throwaway testnet key.
const transport = new StdioClientTransport({
  command: "node",
  args: ["dist/bin.js"],
  env: {
    ...process.env,
    EGRESS_POLICY: "./policy.example.yaml",
    EGRESS_SENDER_SECRET: Keypair.random().secret(),
    EGRESS_STATE_DIR: "./.egress-demo",
  } as Record<string, string>,
  stderr: "pipe",
});
transport.stderr?.on("data", (chunk: Buffer) => console.log("[server stderr]", chunk.toString().trim()));

const client = new Client({ name: "quickstart-stdio", version: "0" });
await client.connect(transport);
console.log("server:", JSON.stringify(client.getServerVersion()));
console.log("tools:", (await client.listTools()).tools.map((t) => t.name).join(", "));

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  console.log(`\n${name} ${JSON.stringify(args)}${result.isError ? "  (isError)" : ""}\n${result.content[0]?.text}`);
}

await call("egress_list_corridors");
await call("egress_prepare_payout", { anchor: "testanchor.stellar.org", receiverId: "acme-supplier", amount: "50" });
await call("egress_prepare_payout", { anchor: "evil.example", receiverId: "acme-supplier", amount: "50" });
await client.close();
```

```sh
../Egress-sdk/node_modules/.bin/tsx quickstart-stdio.ts
```

Captured output on 2026-12-31:

```
[server stderr] egress-mcp ready on stdio
server: {"name":"egress-mcp","version":"0.1.0"}
tools: egress_list_corridors, egress_get_quote, egress_prepare_payout, egress_execute_payout, egress_payout_status

egress_list_corridors {}
[
  {
    "anchor": "testanchor.stellar.org",
    "assetCode": "USDC",
    "enabled": true,
    "receivers": [ { "id": "acme-supplier", "label": "Acme Supplies Ltd" } ],
    "caps": { "perPayout": "500", "daily": "1000", "monthly": "5000", "approvalAbove": "200" }
  }
]

egress_prepare_payout {"anchor":"testanchor.stellar.org","receiverId":"acme-supplier","amount":"50"}
{ "allowed": false, "requiresApproval": false,
  "reasons": [ "testanchor.stellar.org does not accept USDC in SEP-31 /info" ] }

egress_prepare_payout {"anchor":"evil.example","receiverId":"acme-supplier","amount":"50"}
{ "allowed": false, "requiresApproval": false,
  "reasons": [ "anchor evil.example is not allowlisted",
               "receiver acme-supplier is not registered with anchor evil.example",
               "no per-payout cap configured for " ] }
```

(The JSON is shown compacted here; the server prints it with two-space indentation.) This is what the real server did against the
real testnet reference anchor: it discovered the anchor, authenticated with SEP-10 (using the throwaway key), read `/info`, saw no
SEP-31 asset and refused to plan a payout. `enabled: true` with no `anchorInfo` in the corridor list means the anchor's `/info` does
not list the asset. The allowlist refused `evil.example` without contacting it. Both prepare calls were recorded in
`.egress-demo/audit.jsonl`. Remove the `.egress-demo` directory and `quickstart-stdio.ts` afterwards (`npm run lint` would otherwise lint the stray
script).

A real payout needs an anchor that enables a SEP-31 asset and accepts your business as a sending customer, a funded testnet
account holding the asset, and receivers filled in from your own records. Edit `policy.yaml` accordingly.

## Where next

- Connect a host: [Client setup](client-setup.md).
- Understand the lifecycle: [How it works](../concepts/how-it-works.md).
- Configure limits: [Policy file](../reference/policy.md).
- Day-to-day approval and audit: [Guide for business owners](../guides/business-owners.md).
