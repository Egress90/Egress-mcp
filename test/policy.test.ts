import { describe, expect, it } from "vitest";
import { evaluate, parsePolicy, toStroops, fromStroops } from "../src/index.js";

const yaml = (extra = "") => `
anchors:
  - domain: a.example
    asset: { code: USDC, issuer: GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5 }
limits:
  perPayout: { USDC: "500" }
  daily: { USDC: "800" }
  monthly: { USDC: "2000" }
  approvalAbove: { USDC: "200" }
receivers:
  - { id: r1, anchor: a.example, customerId: c1 }
${extra}`;
const none = { daily: 0n, monthly: 0n };
const req = { anchor: "a.example", receiverId: "r1", assetCode: "USDC", amount: "100" };

describe("money", () => {
  it("round-trips 7-decimal amounts exactly", () => {
    expect(toStroops("0.1234567")).toBe(1234567n);
    expect(fromStroops(toStroops("12.5"))).toBe("12.5");
    expect(() => toStroops("1.12345678")).toThrow();
    expect(() => toStroops("-1")).toThrow();
  });
});

describe("policy", () => {
  const p = parsePolicy(yaml());
  it("allows a payout inside every cap", () => {
    expect(evaluate(p, req, none)).toEqual({ allowed: true, requiresApproval: false, reasons: [] });
  });
  it("flags approval above the threshold", () => {
    expect(evaluate(p, { ...req, amount: "300" }, none).requiresApproval).toBe(true);
  });
  it("denies above the per-payout cap", () => {
    expect(evaluate(p, { ...req, amount: "501" }, none).allowed).toBe(false);
  });
  it("applies daily and monthly caps to what was already spent", () => {
    expect(evaluate(p, { ...req, amount: "300" }, { daily: toStroops("600"), monthly: 0n }).reasons[0]).toMatch(/daily/);
    expect(evaluate(p, req, { daily: 0n, monthly: toStroops("1950") }).reasons[0]).toMatch(/monthly/);
  });
  it("denies unknown receivers, anchors and assets", () => {
    expect(evaluate(p, { ...req, receiverId: "x" }, none).allowed).toBe(false);
    expect(evaluate(p, { ...req, anchor: "evil.example" }, none).allowed).toBe(false);
    expect(evaluate(p, { ...req, assetCode: "EURC" }, none).allowed).toBe(false);
  });
  it("fails closed without a per-payout cap and refuses mainnet", () => {
    expect(() => parsePolicy(yaml().replace('perPayout: { USDC: "500" }', "perPayout: {}"))).toThrow(/perPayout/);
    expect(() => parsePolicy(`network: { passphrase: "Public Global Stellar Network ; September 2015" }\n${yaml()}`)).toThrow(/Mainnet/);
  });
});
