import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Keypair } from "@stellar/stellar-sdk";
import { loadSigner } from "../src/index.js";
import { startMockAnchor, type MockAnchor } from "./anchor.js";
import { startHorizonStub, type HorizonStub } from "./horizon.js";

// These tests run the built command in its own process, the way an MCP host does.
const BIN = resolve("dist/bin.js");
const EXAMPLE = resolve("examples/signer-module.mjs");
let anchor: MockAnchor;
let horizon: HorizonStub;
let dir = "";
let env: Record<string, string>;

const run = (args: string[], extra: Record<string, string> = {}) =>
  new Promise<{ code: number; out: string; err: string }>((done) => {
    execFile(process.execPath, [BIN, ...args], { env: { ...env, ...extra } }, (e, out, err) =>
      done({ code: e ? Number(e.code) : 0, out, err }),
    );
  });

beforeAll(async () => {
  anchor = await startMockAnchor();
  horizon = await startHorizonStub();
});
afterAll(async () => {
  await anchor.close();
  await horizon.close();
});
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "egress-cli-"));
  const policy = join(dir, "policy.yaml");
  writeFileSync(
    policy,
    `network: { horizonUrl: "${horizon.url}" }
anchors: [{ domain: "${anchor.host}", asset: { code: USDC } }]
limits: { perPayout: { USDC: "500" }, approvalAbove: { USDC: "100" } }
receivers: [{ id: acme, anchor: "${anchor.host}", customerId: c-1 }]
`,
  );
  env = { PATH: process.env.PATH ?? "", EGRESS_POLICY: policy, EGRESS_STATE_DIR: join(dir, "state"), EGRESS_SENDER_SECRET: Keypair.random().secret() };
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("egress-mcp over stdio", () => {
  it("pays after a person approves with the command line, and the audit log verifies", async () => {
    const client = new Client({ name: "cli-test", version: "0" });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [BIN], env, stderr: "ignore" }));
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[] };
      return JSON.parse(r.content[0]!.text) as Record<string, string>;
    };
    try {
      expect((await client.listTools()).tools).toHaveLength(5);
      const before = horizon.submissions;
      const { planId } = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "150" });
      expect((await call("egress_execute_payout", { planId })).status).toBe("approval_required");
      expect((await run(["approvals"])).out).toMatch(new RegExp(`${planId}\tpending`));
      expect((await run(["approve", planId!])).out).toContain("approved");
      expect((await call("egress_execute_payout", { planId })).status).toBe("submitted");
      expect(horizon.submissions).toBe(before + 1);
    } finally {
      await client.close();
    }
    const ok = await run(["audit", "verify"]);
    expect(ok.code).toBe(0);
    const head = /head (\w+)/.exec(ok.out)?.[1] as string;
    const file = join(dir, "state", "audit.jsonl");
    const text = readFileSync(file, "utf8");
    writeFileSync(file, text.split("\n").slice(0, -2).join("\n") + "\n");
    expect((await run(["audit", "verify"])).code).toBe(0);
    expect(await run(["audit", "verify", "--head", head])).toMatchObject({ code: 1, err: expect.stringContaining("missing from the end") });
    writeFileSync(file, text.replace('"amount":"150"', '"amount":"1"'));
    expect(await run(["audit", "verify"])).toMatchObject({ code: 1, err: expect.stringMatching(/BROKEN at line 1/) });
  });

  it("checks a policy, and explains a wrong one without a stack trace", async () => {
    expect((await run(["policy", "check"])).out).toContain("approvalAbove\t100 USDC");
    writeFileSync(env.EGRESS_POLICY!, readFileSync(env.EGRESS_POLICY!, "utf8").replace("approvalAbove", "approveAbove"));
    const r = await run(["policy", "check"]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/Unrecognized key: "approveAbove"/);
    expect(r.err).not.toMatch(/\n\s+at /);
  });

  it("exits with 2 and the usage text on a wrong command", async () => {
    for (const args of [["nope"], ["customer", "update"], ["audit"]]) expect(await run(args)).toMatchObject({ code: 2, err: expect.stringContaining("Usage") });
  });
});

describe("signer sources", () => {
  const kp = Keypair.random();
  const write = (name: string, text: string) => {
    const f = join(dir, name);
    writeFileSync(f, text);
    return f;
  };
  it("loads the example module, and the server starts with it", async () => {
    process.env.MY_TESTNET_SECRET = kp.secret();
    try {
      const s = await loadSigner({ EGRESS_SIGNER_MODULE: EXAMPLE });
      expect(s.publicKey()).toBe(kp.publicKey());
    } finally {
      delete process.env.MY_TESTNET_SECRET;
    }
    const rest = { ...env };
    delete rest.EGRESS_SENDER_SECRET;
    const client = new Client({ name: "signer-test", version: "0" });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [BIN], stderr: "ignore", env: { ...rest, EGRESS_SIGNER_MODULE: EXAMPLE, MY_TESTNET_SECRET: kp.secret() } }));
    expect((await client.listTools()).tools).toHaveLength(5);
    await client.close();
  });
  it("refuses two sources at once, and none", async () => {
    await expect(loadSigner({ EGRESS_SIGNER_MODULE: EXAMPLE, EGRESS_SENDER_SECRET: kp.secret() })).rejects.toThrow(/not both/);
    await expect(loadSigner({})).rejects.toThrow(/EGRESS_SENDER_SECRET/);
  });
  it("explains a bad module without printing what it threw", async () => {
    const s = kp.secret();
    const cases: [string, RegExp][] = [
      [join(dir, "missing.mjs"), /could not be loaded/],
      [write("throws.mjs", `throw new Error("${s}")`), /could not be loaded/],
      [write("notfn.mjs", "export default 1"), /default-export a function/],
      [write("fails.mjs", `export default () => { throw new Error("${s}") }`), /failed to create/],
      [write("empty.mjs", "export default () => ({})"), /returned no signer/],
      [write("badkey.mjs", `export default () => ({ publicKey: () => "${s}", signTransaction: async () => "" })`), /not a valid G/],
    ];
    for (const [file, message] of cases) {
      const e = (await loadSigner({ EGRESS_SIGNER_MODULE: file }).catch((x: unknown) => x)) as Error;
      expect(e.message).toMatch(message);
      expect(e.message).not.toContain(s);
    }
  });
});
