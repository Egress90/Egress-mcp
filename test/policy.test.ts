import { describe, expect, it } from "vitest";
import { evaluate, loadPolicy, parsePolicy, toStroops, fromStroops } from "../src/index.js";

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
  const G = "issuer: GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
  const change = (from: string, to: string) => {
    const text = yaml();
    expect(text).toContain(from);
    return text.replace(from, to);
  };
  it.each<[string, string, RegExp]>([
    ["a misspelled cap", change("approvalAbove", "aprovalAbove"), /limits: Unrecognized key: "aprovalAbove"/],
    ["an unknown top-level key", yaml("limit: {}"), /Unrecognized key: "limit"/],
    ["an unknown receiver key", change("customerId: c1", "customerid: c1"), /receivers\.0: Unrecognized key/],
    ["a receiver listed twice", yaml("  - { id: r1, anchor: a.example }"), /receiver r1 is listed twice/],
    ["an anchor listed twice", change("limits:", `  - { domain: a.example, asset: { code: USDC, ${G} } }\nlimits:`), /anchor a\.example is listed twice/],
    ["a receiver on an unknown anchor", change("anchor: a.example, customerId", "anchor: b.example, customerId"), /b\.example/],
    ["a cap for an asset no anchor takes", change('daily: { USDC: "800" }', 'daily: { USDT: "800" }'), /limits\.daily\.USDT matches no anchor asset/],
    ["a negative cap", change('"800"', '"-1"'), /limits\.daily\.USDC/],
    ["more than seven decimals", change('"800"', '"1.12345678"'), /limits\.daily\.USDC/],
    ["a number instead of a string", change('"800"', "800"), /limits\.daily\.USDC/],
    ["an unknown window", change("limits:", "limits:\n  window: weekly"), /limits\.window/],
    ["no anchors", "anchors: []\nreceivers: []", /anchors/],
    ["an approval webhook over plain HTTP", yaml("approval: { webhook: { url: 'http://x.example/a', decisionUrl: 'https://x.example/{id}' } }"), /approval\.webhook\.url: must use https/],
    ["a decision URL without {id}", yaml("approval: { webhook: { url: 'https://x.example/a', decisionUrl: 'https://x.example/b' } }"), /must contain \{id\}/],
    ["a zero approval timeout", yaml("approval: { timeoutMinutes: 0 }"), /approval\.timeoutMinutes/],
  ])("refuses %s", (_name, text, message) => {
    expect(() => parsePolicy(text)).toThrow(message);
  });
  it("loads the example policy that ships with the package", () => {
    expect(loadPolicy("policy.example.yaml").receivers).toHaveLength(1);
  });
  it("applies a receiver's own caps on top of the shared ones", () => {
    const q = parsePolicy(change("customerId: c1", 'customerId: c1, limits: { perPayout: "150", daily: "200" }'));
    expect(evaluate(q, { ...req, amount: "151" }, none).reasons).toEqual(["amount exceeds the per-payout cap of 150 USDC for receiver r1"]);
    const spent = { ...none, receiverDaily: toStroops("150") };
    expect(evaluate(q, { ...req, amount: "50" }, spent).allowed).toBe(true);
    expect(evaluate(q, { ...req, amount: "50.0000001" }, spent).reasons[0]).toMatch(/daily cap of 200 USDC for receiver r1/);
  });
  it("fails closed without a per-payout cap and refuses mainnet", () => {
    expect(() => parsePolicy(yaml().replace('perPayout: { USDC: "500" }', "perPayout: {}"))).toThrow(/perPayout/);
    expect(() => parsePolicy(`network: { passphrase: "Public Global Stellar Network ; September 2015" }\n${yaml()}`)).toThrow(/Mainnet/);
  });
});
