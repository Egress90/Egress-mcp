import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AuditLog } from "../src/index.js";

let dir: string;
let file: string;
let log: AuditLog;
const lines = () => readFileSync(file, "utf8").trim().split("\n");
const write = (l: string[]) => writeFileSync(file, l.join("\n") + "\n");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "egress-audit-"));
  file = join(dir, "audit.jsonl");
  log = new AuditLog(file);
  for (let i = 0; i < 4; i++) log.append("test", { i, amount: "10" });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("audit chain", () => {
  it("verifies an untouched log and continues after a restart", () => {
    new AuditLog(file).append("test", { i: 4 });
    const r = log.verify();
    expect(r).toMatchObject({ ok: true, lines: 5, hashed: 5 });
    expect(r.head).toBe((JSON.parse(lines()[4] as string) as { hash: string }).hash);
  });
  it("names the line that was edited", () => {
    write(lines().map((l, i) => (i === 1 ? l.replace('"10"', '"1"') : l)));
    expect(log.verify()).toMatchObject({ ok: false, brokenLine: 2, reason: expect.stringMatching(/changed/) });
  });
  it("finds a removed, moved or inserted line", () => {
    const l = lines();
    write([l[0]!, l[2]!, l[3]!]);
    expect(log.verify()).toMatchObject({ ok: false, brokenLine: 2 });
    write([l[0]!, l[2]!, l[1]!, l[3]!]);
    expect(log.verify()).toMatchObject({ ok: false, brokenLine: 2 });
    write([...l, '{"ts":"2027-01-01T00:00:00Z","type":"fake"}']);
    expect(log.verify()).toMatchObject({ ok: false, brokenLine: 5 });
  });
  it("accepts older lines without a hash before the chain and protects them from then on", () => {
    write(['{"ts":"2026-12-01T00:00:00Z","type":"old","amount":"5"}']);
    log.append("new");
    expect(log.verify()).toMatchObject({ ok: true, lines: 2, hashed: 1 });
    write(lines().map((l, i) => (i === 0 ? l.replace('"5"', '"6"') : l)));
    expect(log.verify()).toMatchObject({ ok: false, brokenLine: 2 });
  });
  it("stops instead of skipping a line it cannot read", () => {
    appendFileSync(file, "{broken\n");
    expect(() => log.spent("USDC")).toThrow(/line 5 is not valid JSON/);
  });
});
