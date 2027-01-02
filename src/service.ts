import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Networks } from "@stellar/stellar-sdk";
import {
  CustomerInfoNeededError,
  EgressClient,
  EgressError,
  PaymentError,
  TransactionInfoNeededError,
  isLoopback,
  redact,
  type Sep31Info,
  type Sep31Transaction,
  type Signer,
} from "@egress90/sdk";
import { ApprovalStore, hashPlan } from "./approval.js";
import { AuditLog } from "./audit.js";
import { fromStroops, toStroops } from "./money.js";
import { DEFAULT_HORIZON, evaluate, type Policy, type Verdict } from "./policy.js";
import { ApprovalWebhook } from "./webhook.js";

/** The slice of `EgressClient` the service uses; tests and other runtimes can supply their own. */
export type AnchorClient = Pick<
  EgressClient,
  "anchorInfo" | "info" | "price" | "quote" | "customer" | "putCustomer" | "createTransaction" | "payTransaction" | "transaction"
>;

export interface ServiceOptions {
  policy: Policy;
  signer: Signer;
  stateDir: string;
  clientFor?: (anchorDomain: string) => AnchorClient;
  /** Minutes a prepared plan stays executable. Default 30. */
  planTtlMinutes?: number;
  now?: () => Date;
  /** Shared secret of the approval webhook. Required when the policy configures one. */
  approvalSecret?: string;
  /** Fetch used for the approval webhook. */
  webhookFetch?: typeof fetch;
}

export type CustomerUpdateResult =
  | { status: "updated"; receiverId: string; fields: string[] }
  | { status: "nothing_needed"; receiverId: string; customerStatus: string }
  | { status: "missing_fields"; receiverId: string; missing: { name: string; description?: string }[] };

export interface Plan {
  id: string;
  createdAt: string;
  expiresAt: string;
  anchor: string;
  receiverId: string;
  assetCode: string;
  assetIssuer?: string;
  amount: string;
  destinationAsset?: string;
  fundingMethod?: string;
  indicativePrice?: unknown;
  anchorLimits?: { min?: number; max?: number; fee_fixed?: number; fee_percent?: number };
}

export interface PrepareResult {
  planId?: string;
  allowed: boolean;
  requiresApproval: boolean;
  reasons: string[];
  plan?: Plan;
}

export type ExecuteResult =
  | { status: "submitted"; transactionId: string; stellarTransactionHash: string; amount: string; assetCode: string }
  | { status: "approval_required"; approvalId: string; how: string; expiresAt?: string }
  | { status: "denied"; reasons: string[] }
  | { status: "customer_info_needed"; customerType?: string; message: string }
  | { status: "transaction_info_needed"; fields: unknown };

export class EgressService {
  readonly audit: AuditLog;
  readonly approvals: ApprovalStore;
  private readonly plansDir: string;
  private readonly webhook?: ApprovalWebhook;
  private readonly clients = new Map<string, AnchorClient>();
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly o: ServiceOptions) {
    this.plansDir = join(o.stateDir, "plans");
    mkdirSync(this.plansDir, { recursive: true });
    this.audit = new AuditLog(join(o.stateDir, "audit.jsonl"));
    this.approvals = new ApprovalStore(join(o.stateDir, "approvals"), () => this.now());
    const hook = o.policy.approval?.webhook;
    if (hook) {
      if (!o.approvalSecret) throw new Error("Set EGRESS_APPROVAL_SECRET: the policy configures an approval webhook");
      this.webhook = new ApprovalWebhook({ ...hook, secret: o.approvalSecret, fetch: o.webhookFetch });
    }
  }

  private now() {
    return this.o.now?.() ?? new Date();
  }

  private client(domain: string): AnchorClient {
    let c = this.clients.get(domain);
    if (!c) {
      c =
        this.o.clientFor?.(domain) ??
        new EgressClient({
          domain,
          scheme: isLoopback(domain.split(":")[0] ?? "") ? "http" : "https",
          signer: this.o.signer,
          networkPassphrase: this.o.policy.network?.passphrase ?? Networks.TESTNET,
          horizonUrl: this.o.policy.network?.horizonUrl ?? DEFAULT_HORIZON,
        });
      this.clients.set(domain, c);
    }
    return c;
  }

  private anchorCfg(domain: string) {
    const a = this.o.policy.anchors.find((x) => x.domain === domain);
    if (!a) throw new Error(`anchor ${domain} is not allowlisted`);
    return a;
  }

  private async issuerFor(domain: string): Promise<string | undefined> {
    const cfg = this.anchorCfg(domain);
    if (cfg.asset.issuer) return cfg.asset.issuer;
    const info = await this.client(domain).anchorInfo();
    return info.currencies.find((c) => c.code === cfg.asset.code)?.issuer;
  }

  /** Allowlisted anchors, what they accept (SEP-31 /info), the receivers and the caps in force. */
  async listCorridors() {
    const out = [];
    for (const a of this.o.policy.anchors) {
      const receivers = this.o.policy.receivers
        .filter((r) => r.anchor === a.domain)
        .map((r) => ({ id: r.id, label: r.label, destinationAsset: r.destinationAsset, fundingMethod: r.fundingMethod, limits: r.limits }));
      const lim = this.o.policy.limits ?? {};
      const code = a.asset.code;
      const caps = {
        perPayout: lim.perPayout?.[code],
        daily: lim.daily?.[code],
        monthly: lim.monthly?.[code],
        approvalAbove: lim.approvalAbove?.[code],
        window: lim.window ?? "calendar",
      };
      try {
        const info: Sep31Info = await this.client(a.domain).info();
        const asset = info.receive[code];
        out.push({ anchor: a.domain, assetCode: code, enabled: asset ? (asset.enabled ?? true) : false, anchorInfo: asset, receivers, caps });
      } catch (e) {
        out.push({ anchor: a.domain, assetCode: code, error: redact((e as Error).message), receivers, caps });
      }
    }
    return out;
  }

  /** Indicative (default) or firm SEP-38 quote for a configured receiver's destination asset. */
  async getQuote(a: { anchor: string; receiverId: string; amount: string; firm?: boolean }) {
    const receiver = this.o.policy.receivers.find((r) => r.id === a.receiverId && r.anchor === a.anchor);
    if (!receiver) throw new Error(`receiver ${a.receiverId} is not allowlisted for ${a.anchor}`);
    if (!receiver.destinationAsset) throw new Error(`receiver ${a.receiverId} has no destinationAsset configured`);
    const cfg = this.anchorCfg(a.anchor);
    const issuer = await this.issuerFor(a.anchor);
    const req = {
      sell_asset: issuer ? `stellar:${cfg.asset.code}:${issuer}` : "native",
      buy_asset: receiver.destinationAsset,
      sell_amount: a.amount,
      context: "sep31" as const,
      buy_delivery_method: receiver.fundingMethod,
    };
    const c = this.client(a.anchor);
    return a.firm ? { firm: true, quote: await c.quote(req) } : { firm: false, price: await c.price(req) };
  }

  private spent(assetCode: string, receiverId: string) {
    const now = this.now();
    const rolling = this.o.policy.limits?.window === "rolling";
    return {
      ...this.audit.spent(assetCode, now, { rolling }),
      receiverDaily: this.audit.spent(assetCode, now, { rolling, receiverId }).daily,
    };
  }

  private log(type: string, data: Record<string, unknown>) {
    this.audit.append(type, data, this.now());
  }

  /** Validate and plan a payout. Never signs or pays. */
  async preparePayout(a: { anchor: string; receiverId: string; amount: string }): Promise<PrepareResult> {
    const cfg = this.o.policy.anchors.find((x) => x.domain === a.anchor);
    const assetCode = cfg?.asset.code ?? "";
    const verdict = evaluate(
      this.o.policy,
      { anchor: a.anchor, receiverId: a.receiverId, assetCode, amount: a.amount },
      this.spent(assetCode, a.receiverId),
    );
    this.log("payout_prepared", { anchor: a.anchor, receiverId: a.receiverId, assetCode, amount: a.amount, allowed: verdict.allowed, reasons: verdict.reasons });
    if (!verdict.allowed || !cfg) return { allowed: false, requiresApproval: false, reasons: verdict.reasons };

    const receiver = this.o.policy.receivers.find((r) => r.id === a.receiverId)!;
    const c = this.client(a.anchor);
    const reasons = [...verdict.reasons];
    const info = await c.info();
    const asset = info.receive[assetCode];
    if (!asset || asset.enabled === false) reasons.push(`${a.anchor} does not accept ${assetCode} in SEP-31 /info`);
    const n = Number(a.amount);
    if (asset?.min_amount !== undefined && n < asset.min_amount) reasons.push(`amount is below the anchor minimum of ${asset.min_amount}`);
    if (asset?.max_amount !== undefined && n > asset.max_amount) reasons.push(`amount is above the anchor maximum of ${asset.max_amount}`);
    if (receiver.fundingMethod && asset?.funding_methods && !asset.funding_methods.includes(receiver.fundingMethod)) {
      reasons.push(`funding method ${receiver.fundingMethod} is not offered by the anchor`);
    }
    const issuer = await this.issuerFor(a.anchor);
    if (!issuer && !["XLM", "native"].includes(assetCode)) reasons.push(`no issuer known for ${assetCode}; set anchors[].asset.issuer`);
    if (reasons.length > 0) {
      this.log("payout_denied", { anchor: a.anchor, receiverId: a.receiverId, assetCode, amount: a.amount, reasons });
      return { allowed: false, requiresApproval: false, reasons };
    }

    let indicativePrice: unknown;
    if (receiver.destinationAsset && asset?.quotes_supported) {
      indicativePrice = (await this.getQuote({ anchor: a.anchor, receiverId: a.receiverId, amount: a.amount })).price;
    }
    const created = this.now();
    // A plan has to outlive the time a human is given to approve it.
    const ttl = Math.max(this.o.planTtlMinutes ?? 30, this.o.policy.approval?.timeoutMinutes ?? 0);
    const plan: Plan = {
      id: randomUUID(),
      createdAt: created.toISOString(),
      expiresAt: new Date(created.getTime() + ttl * 60_000).toISOString(),
      anchor: a.anchor,
      receiverId: a.receiverId,
      assetCode,
      assetIssuer: issuer,
      amount: a.amount,
      destinationAsset: receiver.destinationAsset,
      fundingMethod: receiver.fundingMethod,
      indicativePrice,
      anchorLimits: asset && { min: asset.min_amount, max: asset.max_amount, fee_fixed: asset.fee_fixed, fee_percent: asset.fee_percent },
    };
    writeFileSync(join(this.plansDir, `${plan.id}.json`), JSON.stringify(plan, null, 2));
    return { planId: plan.id, allowed: true, requiresApproval: verdict.requiresApproval, reasons: [], plan };
  }

  private loadPlan(id: string): Plan {
    if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error("invalid plan id");
    const f = join(this.plansDir, `${id}.json`);
    if (!existsSync(f)) throw new Error(`unknown plan ${id}`);
    return JSON.parse(readFileSync(f, "utf8")) as Plan;
  }

  /** Execute a prepared plan. Policy is re-checked; plans above the approval threshold need a human. */
  executePayout(planId: string): Promise<ExecuteResult> {
    const run = this.chain.then(() => this.executeNow(planId));
    this.chain = run.catch(() => undefined);
    return run;
  }

  /** Undefined once a human approved this exact plan; otherwise what to tell the agent. */
  private async awaitApproval(plan: Plan): Promise<ExecuteResult | undefined> {
    const planId = plan.id;
    const hash = hashPlan(plan);
    const summary = `Pay ${plan.amount} ${plan.assetCode} to receiver ${plan.receiverId} via ${plan.anchor}`;
    const isNew = !this.approvals.get(planId);
    let rec = this.approvals.request(planId, hash, summary, this.o.policy.approval?.timeoutMinutes);
    if (rec.planHash !== hash) throw new Error("approval record does not match this plan");
    if (isNew) this.log("approval_requested", { planId, summary, expiresAt: rec.expiresAt });

    let problem: string | undefined;
    if (rec.status === "pending" && this.webhook) {
      try {
        if (!rec.notifiedAt) {
          const label = this.o.policy.receivers.find((r) => r.id === plan.receiverId)?.label;
          await this.webhook.notify({
            type: "egress.approval_request",
            id: planId,
            planHash: hash,
            summary,
            amount: plan.amount,
            assetCode: plan.assetCode,
            anchor: plan.anchor,
            receiver: { id: plan.receiverId, label },
            createdAt: rec.createdAt,
            expiresAt: rec.expiresAt,
          });
          rec = this.approvals.markNotified(planId);
        }
        const d = await this.webhook.decision(rec);
        if (d) rec = this.approvals.decide(planId, d.decision, { via: "webhook", approver: d.approver });
      } catch (e) {
        problem = redact((e as Error).message);
        this.log("approval_webhook_failed", { planId, error: problem });
        rec = this.approvals.get(planId) ?? rec;
      }
    }

    if (rec.status === "approved") {
      this.log("approval_granted", { planId, via: rec.decidedVia, approver: rec.approver });
      return undefined;
    }
    if (rec.status === "rejected" || rec.status === "expired") {
      this.log(rec.status === "expired" ? "approval_expired" : "payout_rejected", { planId, via: rec.decidedVia, approver: rec.approver });
      return {
        status: "denied",
        reasons: [rec.status === "expired" ? `nobody approved this payout before ${rec.expiresAt}` : "a human rejected this payout"],
      };
    }
    const how = this.webhook
      ? `Sent to the approver. Call egress_execute_payout again once they have decided, or a human can run: egress-mcp approve ${planId}`
      : `A human runs: egress-mcp approve ${planId}`;
    return { status: "approval_required", approvalId: planId, how: problem ? `${how} (webhook problem: ${problem})` : how, expiresAt: rec.expiresAt };
  }

  private async executeNow(planId: string): Promise<ExecuteResult> {
    const plan = this.loadPlan(planId);
    if (this.audit.entries().some((e) => e.type === "payout_submitted" && e.planId === planId)) {
      throw new Error(`plan ${planId} was already executed`);
    }
    if (this.now() > new Date(plan.expiresAt)) throw new Error(`plan ${planId} expired; prepare a new one`);
    const verdict: Verdict = evaluate(
      this.o.policy,
      { anchor: plan.anchor, receiverId: plan.receiverId, assetCode: plan.assetCode, amount: plan.amount },
      this.spent(plan.assetCode, plan.receiverId),
    );
    if (!verdict.allowed) {
      this.log("payout_denied", { planId, reasons: verdict.reasons });
      return { status: "denied", reasons: verdict.reasons };
    }
    if (verdict.requiresApproval) {
      const waiting = await this.awaitApproval(plan);
      if (waiting) return waiting;
    }

    const rcv = this.o.policy.receivers.find((r) => r.id === plan.receiverId)!;
    const cfg = this.anchorCfg(plan.anchor);
    const c = this.client(plan.anchor);
    try {
      const receiverId = rcv.customerId ?? (await c.putCustomer(rcv.fields ?? {})).id;
      const senderId = cfg.senderCustomerId ?? (cfg.senderFields ? (await c.putCustomer(cfg.senderFields)).id : undefined);
      let quoteId: string | undefined;
      const info = await c.info();
      if (plan.destinationAsset && info.receive[plan.assetCode]?.quotes_supported) {
        const q = await this.getQuote({ anchor: plan.anchor, receiverId: plan.receiverId, amount: plan.amount, firm: true });
        quoteId = (q.quote as { id: string }).id;
      }
      const created = await c.createTransaction({
        amount: plan.amount,
        asset_code: plan.assetCode,
        asset_issuer: plan.assetIssuer,
        destination_asset: plan.destinationAsset,
        quote_id: quoteId,
        funding_method: plan.fundingMethod,
        sender_id: senderId,
        receiver_id: receiverId,
      });
      this.log("payout_created", { planId, anchor: plan.anchor, receiverId: plan.receiverId, customerId: receiverId, transactionId: created.id });
      // Counted against the caps before paying: a failed or ambiguous submit must not free up budget.
      this.log("payout_submitted", { planId, anchor: plan.anchor, receiverId: plan.receiverId, assetCode: plan.assetCode, amount: plan.amount, transactionId: created.id });
      try {
        const paid = await c.payTransaction(created, { code: plan.assetCode, issuer: plan.assetIssuer }, plan.amount);
        this.log("payout_paid", { planId, transactionId: created.id, stellarTransactionHash: paid.hash });
        return { status: "submitted", transactionId: created.id, stellarTransactionHash: paid.hash, amount: plan.amount, assetCode: plan.assetCode };
      } catch (e) {
        this.log("payout_pay_failed", { planId, transactionId: created.id, ...failure(e) });
        throw e;
      }
    } catch (e) {
      if (e instanceof CustomerInfoNeededError) {
        this.log("payout_customer_info_needed", { planId, customerType: e.customerType });
        return { status: "customer_info_needed", customerType: e.customerType, message: "The anchor needs more SEP-12 customer data. A human must add it to the receiver record in the policy file, then prepare the payout again." };
      }
      if (e instanceof TransactionInfoNeededError) {
        this.log("payout_transaction_info_needed", { planId });
        return { status: "transaction_info_needed", fields: e.fields };
      }
      throw e;
    }
  }

  /** Status of a payout created by this server, including any information the anchor still needs. */
  async payoutStatus(transactionId: string): Promise<{ transaction: Sep31Transaction; needs?: unknown }> {
    const created = this.audit.entries().find((e) => e.type === "payout_created" && e.transactionId === transactionId);
    if (!created) throw new Error(`unknown transaction ${transactionId}`);
    const tx = await this.client(String(created.anchor)).transaction(transactionId);
    const anchor = String(created.anchor);
    this.log("payout_status_checked", { anchor, transactionId, status: tx.status });
    this.recordRefund(anchor, transactionId, tx);
    const needs =
      tx.status === "pending_customer_info_update"
        ? { action: `A human adds the fields to receiver ${String(created.receiverId ?? "")} in the policy file and runs: egress-mcp customer update ${String(created.receiverId ?? "<receiverId>")} ${transactionId}`, message: tx.required_info_message, fields: tx.required_info_updates }
        : tx.status === "pending_transaction_info_update"
          ? { action: "A human must supply the requested transaction fields", message: tx.required_info_message, fields: tx.required_info_updates }
          : undefined;
    return { transaction: tx, needs };
  }

  /**
   * Give budget back when the anchor reports a refund, or ended a transaction that Stellar never paid.
   * Only an increase is written, so polling the same status again frees nothing more.
   */
  private recordRefund(anchor: string, transactionId: string, tx: Sep31Transaction) {
    const entries = this.audit.entries();
    const mine = (type: string) => entries.find((e) => e.type === type && e.anchor === anchor && e.transactionId === transactionId);
    const submitted = mine("payout_submitted");
    if (!submitted) return;
    const sent = toStroops(String(submitted.amount));
    const failed = entries.find((e) => e.type === "payout_pay_failed" && e.planId === submitted.planId);
    let back = 0n;
    if (tx.refunds?.amount_refunded !== undefined) back = toStroops(String(tx.refunds.amount_refunded));
    else if (tx.status === "refunded") back = sent;
    else if (["expired", "error"].includes(tx.status) && ["not_sent", "rejected"].includes(String(failed?.outcome))) back = sent;
    if (back > sent) back = sent;
    if (back <= this.audit.refunded(anchor, transactionId, entries)) return;
    this.log("payout_refunded", { anchor, transactionId, planId: submitted.planId, assetCode: submitted.assetCode, amount: fromStroops(back), status: tx.status });
  }

  /**
   * Answer `pending_customer_info_update`: read what the anchor still needs and send those fields from the
   * policy file. For the command line only. It is not a tool, so an agent cannot supply customer data.
   */
  async updateCustomer(receiverId: string, transactionId: string): Promise<CustomerUpdateResult> {
    const receiver = this.o.policy.receivers.find((r) => r.id === receiverId);
    if (!receiver) throw new Error(`receiver ${receiverId} is not in the policy file`);
    const entries = this.audit.entries();
    const created = entries.find((e) => e.type === "payout_created" && e.transactionId === transactionId && e.anchor === receiver.anchor);
    const plan = entries.find((e) => e.type === "payout_submitted" && e.transactionId === transactionId && e.anchor === receiver.anchor);
    if (!created || (created.receiverId ?? plan?.receiverId) !== receiverId) {
      throw new Error(`transaction ${transactionId} is not a payout to ${receiverId}`);
    }
    const c = this.client(receiver.anchor);
    const id = receiver.customerId ?? (typeof created.customerId === "string" ? created.customerId : undefined);
    const customer = await c.customer({ id, transaction_id: transactionId });
    const needed = Object.entries(customer.fields ?? {});
    if (needed.length === 0) return { status: "nothing_needed", receiverId, customerStatus: customer.status };
    const have = receiver.fields ?? {};
    const missing = needed.filter(([name, f]) => !f.optional && (f.type === "binary" || have[name] === undefined));
    if (missing.length > 0) {
      return { status: "missing_fields", receiverId, missing: missing.map(([name, f]) => ({ name, description: f.type === "binary" ? "a file, which the policy file cannot hold; send it to the anchor yourself" : f.description })) };
    }
    const send = Object.fromEntries(needed.filter(([name, f]) => f.type !== "binary" && have[name] !== undefined).map(([name]) => [name, have[name] as string | number]));
    await c.putCustomer({ ...(id ? { id } : {}), transaction_id: transactionId, ...send });
    this.log("customer_updated", { receiverId, transactionId, fields: Object.keys(send) });
    return { status: "updated", receiverId, fields: Object.keys(send) };
  }
}

/** What is known about a failed payment. `not_sent` means it was refused before anything was submitted. */
function failure(e: unknown): { error: string; outcome: "not_sent" | "rejected" | "unknown"; stellarTransactionHash?: string } {
  const error = (e as Error).message;
  if (e instanceof PaymentError) return { error, outcome: e.outcome, stellarTransactionHash: e.hash };
  return { error, outcome: e instanceof EgressError ? "not_sent" : "unknown" };
}
