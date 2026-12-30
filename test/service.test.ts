import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { keypairSigner } from "@egress90/sdk";
import { EgressService, createServer, parsePolicy } from "../src/index.js";
import { startMockAnchor, type MockAnchor } from "./anchor.js";
import { startHorizonStub, type HorizonStub } from "./horizon.js";

let anchor: MockAnchor;
let horizon: HorizonStub;
let dir: string;
let service: EgressService;
let client: Client;

const policy = (host: string, horizonUrl: string, receiverExtra = "") =>
  parsePolicy(`
network: { passphrase: "${Networks.TESTNET}", horizonUrl: "${horizonUrl}" }
anchors:
  - domain: "${host}"
    asset: { code: USDC }
limits:
  perPayout: { USDC: "500" }
  daily: { USDC: "400" }
  approvalAbove: { USDC: "100" }
receivers:
  - id: acme
    anchor: "${host}"
    fields: { first_name: Acme, email_address: ap@example.com }
    ${receiverExtra}
`);

async function connect(p: ReturnType<typeof policy>) {
  service = new EgressService({ policy: p, signer: keypairSigner(Keypair.random()), stateDir: dir });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(service).connect(a);
  client = new Client({ name: "test", version: "0" });
  await client.connect(b);
}

async function call(name: string, args: Record<string, unknown> = {}) {
  const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  const text = r.content[0]?.text ?? "";
  // Test helper: tool results are asserted field by field, so the parsed JSON is deliberately loose.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { isError: r.isError ?? false, text, json: r.isError ? undefined : (JSON.parse(text) as Record<string, any>) };
}

beforeAll(async () => {
  anchor = await startMockAnchor();
  horizon = await startHorizonStub();
});
afterAll(async () => {
  await anchor.close();
  await horizon.close();
});
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "egress-"));
  await connect(policy(anchor.host, horizon.url));
});

describe("MCP tools", () => {
  it("exposes the five tools", async () => {
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "egress_execute_payout",
      "egress_get_quote",
      "egress_list_corridors",
      "egress_payout_status",
      "egress_prepare_payout",
    ]);
  });

  it("lists corridors from the anchor's /info with the caps in force", async () => {
    const r = await call("egress_list_corridors");
    expect(r.json?.[0].anchorInfo.funding_methods).toEqual(["SEPA"]);
    expect(r.json?.[0].caps.perPayout).toBe("500");
    expect(r.json?.[0].receivers[0].id).toBe("acme");
  });

  it("prepares, executes, and reports status end to end", async () => {
    const prep = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "50" });
    expect(prep.json?.allowed).toBe(true);
    const exec = await call("egress_execute_payout", { planId: prep.json?.planId });
    expect(exec.json?.status).toBe("submitted");
    expect(horizon.submissions).toBeGreaterThan(0);
    expect(anchor.customerPuts).toBe(1);
    const st = await call("egress_payout_status", { transactionId: exec.json?.transactionId });
    expect(st.json?.transaction.status).toBe("pending_receiver");
    const types = service.audit.entries().map((e) => e.type);
    expect(types).toEqual(expect.arrayContaining(["payout_prepared", "payout_created", "payout_submitted", "payout_paid"]));
  });

  it("refuses to execute the same plan twice", async () => {
    const prep = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "10" });
    await call("egress_execute_payout", { planId: prep.json?.planId });
    const again = await call("egress_execute_payout", { planId: prep.json?.planId });
    expect(again.isError).toBe(true);
    expect(again.text).toMatch(/already executed/);
  });

  it("denies unknown receivers and over-cap amounts before touching the anchor", async () => {
    const bad = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "nobody", amount: "5" });
    expect(bad.json?.allowed).toBe(false);
    const big = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "501" });
    expect(big.json?.reasons[0]).toMatch(/per-payout cap/);
  });

  it("enforces the daily cap using the audit log", async () => {
    // Each payout is below the approval threshold of 100; daily cap is 400.
    for (let i = 0; i < 4; i++) {
      const p = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "100" });
      expect((await call("egress_execute_payout", { planId: p.json?.planId })).json?.status).toBe("submitted");
    }
    const over = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "1" });
    expect(over.json?.allowed).toBe(false);
    expect(over.json?.reasons[0]).toMatch(/daily cap/);
  });

  it("holds payouts above the threshold until a human approves", async () => {
    const prep = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "150" });
    expect(prep.json?.requiresApproval).toBe(true);
    // The Horizon stub is shared by every test, so compare against the count before this payout.
    const before = horizon.submissions;
    const waiting = await call("egress_execute_payout", { planId: prep.json?.planId });
    expect(waiting.json?.status).toBe("approval_required");
    expect(horizon.submissions).toBe(before);
    service.approvals.decide(prep.json?.planId, "approved");
    const done = await call("egress_execute_payout", { planId: prep.json?.planId });
    expect(done.json?.status).toBe("submitted");
    expect(horizon.submissions).toBe(before + 1);
  });

  it("does not pay a rejected plan", async () => {
    const prep = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "150" });
    await call("egress_execute_payout", { planId: prep.json?.planId });
    service.approvals.decide(prep.json?.planId, "rejected");
    const r = await call("egress_execute_payout", { planId: prep.json?.planId });
    expect(r.json?.status).toBe("denied");
  });

  it("reports anchor minimums at prepare time", async () => {
    const prep = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "0.5" });
    expect(prep.json?.allowed).toBe(false);
    expect(prep.json?.reasons[0]).toMatch(/minimum/);
  });

  it("quotes in the receiver's currency and uses a firm quote when paying", async () => {
    const a = await startMockAnchor({ quotesSupported: true });
    try {
      await connect(policy(a.host, horizon.url, 'destinationAsset: "iso4217:NGN"'));
      const q = await call("egress_get_quote", { anchor: a.host, receiverId: "acme", amount: "10" });
      expect(q.json?.firm).toBe(false);
      const prep = await call("egress_prepare_payout", { anchor: a.host, receiverId: "acme", amount: "10" });
      expect(prep.json?.plan.indicativePrice.buy_amount).toBe("15000");
      expect((await call("egress_execute_payout", { planId: prep.json?.planId })).json?.status).toBe("submitted");
      expect(a.quotes).toBe(1);
    } finally {
      await a.close();
    }
  });

  it("surfaces customer_info_needed without paying", async () => {
    const a = await startMockAnchor({ customerInfoNeeded: true });
    try {
      await connect(policy(a.host, horizon.url));
      const before = horizon.submissions;
      const prep = await call("egress_prepare_payout", { anchor: a.host, receiverId: "acme", amount: "10" });
      const r = await call("egress_execute_payout", { planId: prep.json?.planId });
      expect(r.json?.status).toBe("customer_info_needed");
      expect(r.json?.customerType).toBe("sep31-receiver");
      expect(horizon.submissions).toBe(before);
    } finally {
      await a.close();
    }
  });

  it("never writes secrets or tokens to the audit log", async () => {
    const prep = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "10" });
    await call("egress_execute_payout", { planId: prep.json?.planId });
    const raw = JSON.stringify(service.audit.entries());
    expect(raw).not.toMatch(/eyJ/);
    expect(raw).not.toMatch(/\bS[A-Z2-7]{55}\b/);
  });
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});
