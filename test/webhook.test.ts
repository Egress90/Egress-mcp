import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { keypairSigner } from "@egress90/sdk";
import { EgressService, parsePolicy, signWebhook, verifyWebhook } from "../src/index.js";
import { startMockAnchor, type MockAnchor } from "./anchor.js";
import { startHorizonStub, type HorizonStub } from "./horizon.js";

const SECRET = "test-approval-secret-0123456789abcdef";
type Request = { id: string; planHash: string; expiresAt?: string };
let anchor: MockAnchor;
let horizon: HorizonStub;
let hook: http.Server;
let hookUrl = "";
let dir = "";
let received: { body: string; signature?: string }[] = [];
/** What the approver's endpoint answers, given the request it received. */
let answer: (r: Request) => { status: number; body?: string; signature?: string };

const signed = (o: object) => {
  const body = JSON.stringify(o);
  return { status: 200, body, signature: signWebhook(SECRET, "decision", body) };
};
const last = () => JSON.parse(received.at(-1)?.body ?? "{}") as Request;

beforeEach(async () => {
  anchor = await startMockAnchor();
  horizon = await startHorizonStub();
  received = [];
  answer = () => ({ status: 202 });
  dir = mkdtempSync(join(tmpdir(), "egress-hook-"));
  hook = http.createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += String(c);
    if (req.method === "POST") {
      received.push({ body, signature: req.headers["egress-signature"] as string });
      return void res.writeHead(204).end();
    }
    const a = answer(last());
    res.writeHead(a.status, a.signature ? { "egress-signature": a.signature } : {}).end(a.body);
  });
  await new Promise<void>((r) => hook.listen(0, "127.0.0.1", r));
  hookUrl = `http://127.0.0.1:${(hook.address() as { port: number }).port}`;
});
afterEach(async () => {
  await new Promise((r) => (hook.closeAllConnections(), hook.close(r)));
  await anchor.close();
  await horizon.close();
  rmSync(dir, { recursive: true, force: true });
});

const make = (url = hookUrl) =>
  new EgressService({
    policy: parsePolicy(`
network: { horizonUrl: "${horizon.url}" }
anchors: [{ domain: "${anchor.host}", asset: { code: USDC } }]
limits: { perPayout: { USDC: "500" }, approvalAbove: { USDC: "100" } }
approval: { timeoutMinutes: 60, webhook: { url: "${url}/requests", decisionUrl: "${url}/decisions/{id}" } }
receivers: [{ id: acme, label: Acme, anchor: "${anchor.host}", customerId: c-1 }]
`),
    signer: keypairSigner(Keypair.random()),
    stateDir: dir,
    approvalSecret: SECRET,
  });

async function start(s = make()) {
  const { planId } = await s.preparePayout({ anchor: anchor.host, receiverId: "acme", amount: "150" });
  return { s, planId: planId as string, first: await s.executePayout(planId as string) };
}

describe("approval webhook", () => {
  it("sends one signed request and pays after a signed approval", async () => {
    const { s, planId, first } = await start();
    expect(first.status).toBe("approval_required");
    await s.executePayout(planId);
    expect(received).toHaveLength(1);
    expect(verifyWebhook(SECRET, "request", received[0]!.body, received[0]!.signature)).toBe(true);
    expect(JSON.parse(received[0]!.body)).toMatchObject({ type: "egress.approval_request", id: planId, amount: "150", receiver: { id: "acme", label: "Acme" } });
    expect(horizon.submissions).toBe(0);
    answer = (r) => signed({ id: r.id, planHash: r.planHash, decision: "approved", approver: "Ada" });
    expect((await s.executePayout(planId)).status).toBe("submitted");
    expect(horizon.submissions).toBe(1);
    expect(s.approvals.get(planId)).toMatchObject({ decidedVia: "webhook", approver: "Ada" });
  });

  it("does not pay after a signed rejection", async () => {
    answer = (r) => signed({ id: r.id, planHash: r.planHash, decision: "rejected" });
    const { first } = await start();
    expect(first.status).toBe("denied");
  });

  it.each<[string, (r: Request) => ReturnType<typeof answer>]>([
    ["an unsigned approval", (r) => ({ status: 200, body: JSON.stringify({ id: r.id, planHash: r.planHash, decision: "approved" }) })],
    ["an approval signed with another secret", (r) => {
      const body = JSON.stringify({ id: r.id, planHash: r.planHash, decision: "approved" });
      return { status: 200, body, signature: signWebhook("another-secret-0123456789-0123456789", "decision", body) };
    }],
    ["an approval of another plan", (r) => signed({ id: r.id, planHash: "0".repeat(64), decision: "approved" })],
    ["the server's own request sent back", () => ({ status: 200, body: received.at(-1)!.body, signature: received.at(-1)!.signature })],
    ["an unknown decision", (r) => signed({ id: r.id, planHash: r.planHash, decision: "yes" })],
    ["a server error", () => ({ status: 500 })],
  ])("keeps waiting on %s", async (_n, a) => {
    answer = a;
    const { s, first } = await start();
    expect(first).toMatchObject({ status: "approval_required", how: expect.stringMatching(/webhook problem/) });
    expect(horizon.submissions).toBe(0);
    expect(s.audit.entries().some((e) => e.type === "approval_webhook_failed")).toBe(true);
  });

  it("still takes a decision from the command line when the webhook is down", async () => {
    const { s, planId, first } = await start(make("http://127.0.0.1:1"));
    expect(first.status).toBe("approval_required");
    s.approvals.decide(planId, "approved");
    expect((await s.executePayout(planId)).status).toBe("submitted");
  });

  it("needs a secret of at least 32 characters", () => {
    const policy = (make() as unknown as { o: { policy: never } }).o.policy;
    const signer = keypairSigner(Keypair.random());
    expect(() => new EgressService({ policy, signer, stateDir: dir })).toThrow(/EGRESS_APPROVAL_SECRET/);
    expect(() => new EgressService({ policy, signer, stateDir: dir, approvalSecret: "short" })).toThrow(/32 characters/);
  });
});
