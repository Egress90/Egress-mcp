import { readFileSync } from "node:fs";
import { Networks } from "@stellar/stellar-sdk";
import { parse } from "yaml";
import { z } from "zod";
import { fromStroops, toStroops } from "./money.js";

const decimal = z.string().regex(/^\d+(\.\d{1,7})?$/, "positive decimal with at most 7 decimal places");
const caps = z.record(z.string(), decimal);

export const PolicySchema = z
  .object({
    network: z
      .object({
        passphrase: z.string().optional(),
        horizonUrl: z.url().optional(),
      })
      .optional(),
    anchors: z
      .array(
        z.object({
          domain: z.string().min(1),
          asset: z.object({ code: z.string().min(1), issuer: z.string().optional() }),
          senderCustomerId: z.string().optional(),
          senderFields: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
        }),
      )
      .min(1),
    limits: z
      .object({
        perPayout: caps.optional(),
        daily: caps.optional(),
        monthly: caps.optional(),
        approvalAbove: caps.optional(),
      })
      .optional(),
    receivers: z
      .array(
        z.object({
          id: z.string().regex(/^[A-Za-z0-9_.-]+$/),
          label: z.string().optional(),
          anchor: z.string().min(1),
          customerId: z.string().optional(),
          fields: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
          destinationAsset: z.string().optional(),
          fundingMethod: z.string().optional(),
        }),
      )
      .min(1),
  })
  .superRefine((p, ctx) => {
    const domains = new Set(p.anchors.map((a) => a.domain));
    for (const r of p.receivers) {
      if (!domains.has(r.anchor)) {
        ctx.addIssue({ code: "custom", message: `receiver ${r.id} references unknown anchor ${r.anchor}` });
      }
      if (!r.customerId && !r.fields) {
        ctx.addIssue({ code: "custom", message: `receiver ${r.id} needs customerId or fields` });
      }
    }
    for (const a of p.anchors) {
      if (!p.limits?.perPayout?.[a.asset.code]) {
        ctx.addIssue({
          code: "custom",
          message: `limits.perPayout.${a.asset.code} is required (the policy fails closed without a cap)`,
        });
      }
    }
  });

export type Policy = z.infer<typeof PolicySchema>;

export const DEFAULT_HORIZON = "https://horizon-testnet.stellar.org";

export function parsePolicy(text: string): Policy {
  const policy = PolicySchema.parse(parse(text));
  if ((policy.network?.passphrase ?? Networks.TESTNET) === Networks.PUBLIC) {
    throw new Error("Mainnet is not enabled in this release: use the testnet or a local network");
  }
  return policy;
}

export function loadPolicy(path: string): Policy {
  return parsePolicy(readFileSync(path, "utf8"));
}

export interface PayoutRequest {
  anchor: string;
  receiverId: string;
  assetCode: string;
  amount: string;
}

export interface SpendTotals {
  /** Stroops already submitted today (UTC) in this asset. */
  daily: bigint;
  /** Stroops already submitted this month (UTC) in this asset. */
  monthly: bigint;
}

export interface Verdict {
  allowed: boolean;
  requiresApproval: boolean;
  reasons: string[];
}

/** Pure policy check. Runs before anything is signed; the agent cannot override it. */
export function evaluate(policy: Policy, req: PayoutRequest, spent: SpendTotals): Verdict {
  const reasons: string[] = [];
  let amount: bigint;
  try {
    amount = toStroops(req.amount);
  } catch (e) {
    return { allowed: false, requiresApproval: false, reasons: [(e as Error).message] };
  }
  if (amount <= 0n) reasons.push("amount must be greater than zero");
  const anchor = policy.anchors.find((a) => a.domain === req.anchor);
  if (!anchor) reasons.push(`anchor ${req.anchor} is not allowlisted`);
  else if (anchor.asset.code !== req.assetCode) {
    reasons.push(`asset ${req.assetCode} is not allowlisted for ${req.anchor}`);
  }
  const receiver = policy.receivers.find((r) => r.id === req.receiverId);
  if (!receiver) reasons.push(`receiver ${req.receiverId} is not allowlisted`);
  else if (receiver.anchor !== req.anchor) {
    reasons.push(`receiver ${req.receiverId} is not registered with anchor ${req.anchor}`);
  }
  const code = req.assetCode;
  const lim = policy.limits ?? {};
  const per = lim.perPayout?.[code];
  if (per === undefined) reasons.push(`no per-payout cap configured for ${code}`);
  else if (amount > toStroops(per)) reasons.push(`amount exceeds the per-payout cap of ${per} ${code}`);
  const daily = lim.daily?.[code];
  if (daily !== undefined && spent.daily + amount > toStroops(daily)) {
    reasons.push(`daily cap of ${daily} ${code} would be exceeded (already ${fromStroops(spent.daily)})`);
  }
  const monthly = lim.monthly?.[code];
  if (monthly !== undefined && spent.monthly + amount > toStroops(monthly)) {
    reasons.push(`monthly cap of ${monthly} ${code} would be exceeded (already ${fromStroops(spent.monthly)})`);
  }
  const threshold = lim.approvalAbove?.[code];
  const requiresApproval = threshold !== undefined && amount > toStroops(threshold);
  return { allowed: reasons.length === 0, requiresApproval, reasons };
}
