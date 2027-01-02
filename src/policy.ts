import { readFileSync } from "node:fs";
import { Networks } from "@stellar/stellar-sdk";
import { isLoopback } from "@egress90/sdk";
import { parse } from "yaml";
import { z } from "zod";
import { fromStroops, toStroops } from "./money.js";

const decimal = z.string().regex(/^\d+(\.\d{1,7})?$/, "positive decimal with at most 7 decimal places");
const caps = z.record(z.string(), decimal);
const secureUrl = z.url().refine((v) => {
  const u = new URL(v);
  return u.protocol === "https:" || (u.protocol === "http:" && isLoopback(u.hostname));
}, "must use https (http is accepted for localhost only)");

export const PolicySchema = z
  .strictObject({
    network: z
      .strictObject({
        passphrase: z.string().optional(),
        horizonUrl: z.url().optional(),
      })
      .optional(),
    anchors: z
      .array(
        z.strictObject({
          domain: z.string().min(1),
          asset: z.strictObject({ code: z.string().min(1), issuer: z.string().optional() }),
          senderCustomerId: z.string().optional(),
          senderFields: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
        }),
      )
      .min(1),
    limits: z
      .strictObject({
        perPayout: caps.optional(),
        daily: caps.optional(),
        monthly: caps.optional(),
        approvalAbove: caps.optional(),
        /** What `daily` measures: the UTC calendar day (default) or the last 24 hours. */
        window: z.enum(["calendar", "rolling"]).optional(),
      })
      .optional(),
    approval: z
      .strictObject({
        /** A request nobody decides within this time is rejected. */
        timeoutMinutes: z.number().positive().max(10_080).optional(),
        webhook: z
          .strictObject({
            url: secureUrl,
            decisionUrl: secureUrl.refine((v) => v.includes("{id}"), "must contain {id}"),
          })
          .optional(),
      })
      .optional(),
    receivers: z
      .array(
        z.strictObject({
          id: z.string().regex(/^[A-Za-z0-9_.-]+$/),
          label: z.string().optional(),
          anchor: z.string().min(1),
          customerId: z.string().optional(),
          fields: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
          destinationAsset: z.string().optional(),
          fundingMethod: z.string().optional(),
          /** Extra caps for this receiver, in the anchor's asset. They apply on top of `limits`. */
          limits: z.strictObject({ perPayout: decimal.optional(), daily: decimal.optional() }).optional(),
        }),
      )
      .min(1),
  })
  .superRefine((p, ctx) => {
    const domains = new Set(p.anchors.map((a) => a.domain));
    const repeated = (list: string[]) => [...new Set(list.filter((v, i) => list.indexOf(v) !== i))];
    for (const d of repeated(p.anchors.map((a) => a.domain))) {
      ctx.addIssue({ code: "custom", message: `anchor ${d} is listed twice` });
    }
    for (const id of repeated(p.receivers.map((r) => r.id))) {
      ctx.addIssue({ code: "custom", message: `receiver ${id} is listed twice` });
    }
    const codes = new Set(p.anchors.map((a) => a.asset.code));
    for (const k of ["perPayout", "daily", "monthly", "approvalAbove"] as const) {
      for (const code of Object.keys(p.limits?.[k] ?? {})) {
        if (!codes.has(code)) ctx.addIssue({ code: "custom", message: `limits.${k}.${code} matches no anchor asset` });
      }
    }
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
  const result = PolicySchema.safeParse(parse(text));
  if (!result.success) {
    const lines = result.error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message));
    throw new Error(`The policy file is not valid:\n- ${lines.join("\n- ")}`);
  }
  const policy = result.data;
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
  /** Stroops already submitted to this receiver in the daily window. */
  receiverDaily?: bigint;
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
  const own = receiver?.limits;
  if (own?.perPayout !== undefined && amount > toStroops(own.perPayout)) {
    reasons.push(`amount exceeds the per-payout cap of ${own.perPayout} ${code} for receiver ${req.receiverId}`);
  }
  const receiverSpent = spent.receiverDaily ?? 0n;
  if (own?.daily !== undefined && receiverSpent + amount > toStroops(own.daily)) {
    reasons.push(`daily cap of ${own.daily} ${code} for receiver ${req.receiverId} would be exceeded (already ${fromStroops(receiverSpent)})`);
  }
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
