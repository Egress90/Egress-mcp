import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { keypairSigner } from "@egress90/sdk";
import { EgressService, VERSION, createServer, parsePolicy, type ServiceOptions } from "../src/index.js";
import { startMockAnchor, type MockAnchor } from "./anchor.js";
import { startHorizonStub, type HorizonStub } from "./horizon.js";

let anchor: MockAnchor;
let horizon: HorizonStub;
let dir: string;
let service: EgressService;
let client: Client;

const policy = (host: string, horizonUrl: string, receiverExtra = "", extra = "") =>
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
${extra}
`);

async function connect(p: ReturnType<typeof policy>, o: Partial<ServiceOptions> = {}) {
  service = new EgressService({ policy: p, signer: keypairSigner(Keypair.random()), stateDir: dir, ...o });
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
  horizon.mode = "ok";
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
    for (const r0 of r.json?.[0].receivers) {
      expect(r0).not.toHaveProperty("fields");
      expect(r0).not.toHaveProperty("customerId");
    }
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

/** Prepare and execute one payout of `amount` to acme. */
async function payout(amount: string, a: MockAnchor = anchor) {
  const prep = await call("egress_prepare_payout", { anchor: a.host, receiverId: "acme", amount });
  return { prep, exec: await call("egress_execute_payout", { planId: prep.json?.planId ?? "none" }) };
}
const types = () => service.audit.entries().map((e) => e.type);
const spent = () => Number(service.audit.spent("USDC").daily) / 1e7;

describe("refunds", () => {
  it("returns a refunded amount to the caps once, partial first and then the rest", async () => {
    const { exec } = await payout("80");
    const transactionId = exec.json?.transactionId as string;
    const tx = anchor.txs.get(transactionId)!;
    const poll = () => call("egress_payout_status", { transactionId });
    expect(spent()).toBe(80);
    tx.fields = { refunds: { amount_refunded: "30", amount_fee: "0", payments: [] } };
    await poll();
    await poll();
    expect(spent()).toBe(50);
    tx.fields = undefined;
    tx.status = "refunded";
    await poll();
    await poll();
    expect(spent()).toBe(0);
    expect(types().filter((t) => t === "payout_refunded")).toHaveLength(2);
  });

  it("never returns more than was paid", async () => {
    await payout("20");
    const { exec } = await payout("20");
    anchor.txs.get(exec.json?.transactionId)!.fields = { refunds: { amount_refunded: "9999", amount_fee: "0", payments: [] } };
    await call("egress_payout_status", { transactionId: exec.json?.transactionId });
    expect(spent()).toBe(20);
  });

  it.each([
    ["reject" as const, 0],
    ["silent" as const, 50],
  ])("when the transaction expires after a payment that was %s, %d stays counted", async (mode, left) => {
    horizon.mode = mode;
    const { exec } = await payout("50");
    expect(exec.isError).toBe(true);
    expect(spent()).toBe(50);
    const failed = service.audit.entries().find((e) => e.type === "payout_pay_failed");
    expect(failed).toMatchObject({ outcome: mode === "reject" ? "rejected" : "unknown", stellarTransactionHash: expect.stringMatching(/^[0-9a-f]{64}$/) });
    anchor.txs.get(failed?.transactionId as string)!.status = "expired";
    await call("egress_payout_status", { transactionId: failed?.transactionId });
    expect(spent()).toBe(left);
  });
});

describe("limits", () => {
  it("counts a receiver's own daily cap", async () => {
    await connect(policy(anchor.host, horizon.url, 'limits: { daily: "60" }'));
    expect((await payout("40")).exec.json?.status).toBe("submitted");
    const r = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "21" });
    expect(r.json?.reasons[0]).toMatch(/daily cap of 60 USDC for receiver acme/);
  });

  it("measures the daily cap over 24 hours with a rolling window", async () => {
    let now = new Date("2027-03-01T23:30:00Z");
    const rolling = policy(anchor.host, horizon.url);
    rolling.limits!.window = "rolling";
    await connect(rolling, { now: () => now });
    for (let i = 0; i < 4; i++) await payout("100");
    const allowed = async () => (await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "1" })).json?.allowed;
    now = new Date("2027-03-02T00:30:00Z");
    expect(await allowed()).toBe(false);
    now = new Date("2027-03-02T23:31:00Z");
    expect(await allowed()).toBe(true);
    rolling.limits!.window = "calendar";
    now = new Date("2027-03-02T00:30:00Z");
    expect(await allowed()).toBe(true);
  });
});

describe("approval timeout", () => {
  it("treats a request nobody decided as rejected", async () => {
    let now = new Date("2027-03-01T10:00:00Z");
    await connect(policy(anchor.host, horizon.url, "", "approval: { timeoutMinutes: 15 }"), { now: () => now });
    const { prep, exec } = await payout("150");
    expect(exec.json).toMatchObject({ status: "approval_required", expiresAt: "2027-03-01T10:15:00.000Z" });
    now = new Date("2027-03-01T10:15:00Z");
    expect(() => service.approvals.decide(prep.json?.planId, "approved")).toThrow(/expired/);
    const r = await call("egress_execute_payout", { planId: prep.json?.planId });
    expect(r.json?.status).toBe("denied");
    expect(r.json?.reasons[0]).toMatch(/nobody approved/);
  });
});

describe("customer update", () => {
  const needs = {
    first_name: { type: "string" },
    bank_account_number: { type: "string", description: "account" },
    tax_id: { type: "string", optional: true },
  };
  it("lists what is missing, then sends only what was asked for, and logs no values", async () => {
    const a = await startMockAnchor({ customerFields: needs, status: "pending_customer_info_update" });
    try {
      await connect(policy(a.host, horizon.url));
      const { exec } = await payout("10", a);
      const id = exec.json?.transactionId as string;
      expect(JSON.stringify((await call("egress_payout_status", { transactionId: id })).json?.needs)).toContain(`egress-mcp customer update acme ${id}`);
      const puts = a.customerPuts;
      expect(await service.updateCustomer("acme", id)).toMatchObject({ status: "missing_fields", missing: [{ name: "bank_account_number" }] });
      expect(a.customerPuts).toBe(puts);
      await connect(withBank(a.host));
      expect(await service.updateCustomer("acme", id)).toEqual({ status: "updated", receiverId: "acme", fields: ["first_name", "bank_account_number"] });
      expect(a.customerBodies.at(-1)).toContain("0011223344");
      expect(a.customerBodies.at(-1)).toContain(id);
      expect(a.customerBodies.at(-1)).not.toContain("ap@example.com");
      expect(JSON.stringify(service.audit.entries())).not.toContain("0011223344");
      await expect(service.updateCustomer("acme", "tx-999")).rejects.toThrow(/not a payout to acme/);
      await expect(service.updateCustomer("other", id)).rejects.toThrow(/not in the policy/);
    } finally {
      await a.close();
    }
  });
  const withBank = (host: string) => {
    const p = policy(host, horizon.url);
    p.receivers[0]!.fields = { ...p.receivers[0]!.fields, bank_account_number: "0011223344" };
    return p;
  };
});

describe("server details", () => {
  it("reports the package version and an asset the anchor does not list", async () => {
    expect(client.getServerVersion()?.version).toBe(VERSION);
    const a = await startMockAnchor({ unlisted: true });
    try {
      await connect(policy(a.host, horizon.url));
      expect((await call("egress_list_corridors")).json?.[0].enabled).toBe(false);
    } finally {
      await a.close();
    }
  });
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});
