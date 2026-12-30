/** Exact decimal arithmetic for Stellar amounts: 7 decimal places, held as bigint stroops. */
const SCALE = 10_000_000n;

export function toStroops(amount: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,7}))?$/.exec(amount);
  if (!m) throw new Error(`Invalid amount "${amount}": use a positive decimal with at most 7 decimal places`);
  return BigInt(m[1] as string) * SCALE + BigInt((m[2] ?? "").padEnd(7, "0") || "0");
}

export function fromStroops(v: bigint): string {
  const whole = v / SCALE;
  const frac = (v % SCALE).toString().padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}
