# How it works

This page explains the SEP-31 flow the server performs for an agent, the lifecycle of one payout, and what is written where. The
protocol details of each step (and the functions of the SDK behind them) are documented in the
[SDK documentation](https://github.com/Egress90/Egress-sdk/blob/main/docs/concepts/how-it-works.md). Terms are in the
[Glossary](glossary.md); numbers are in [Worked numbers](worked-numbers.md).

## The roles

| SEP-31 role | In this project |
|---|---|
| Sending client | The business. It completes KYB with the receiving anchor outside Egress and authenticates with its Stellar account (the key in `EGRESS_SENDER_SECRET`) |
| Receiving anchor | An anchor listed in `anchors[]` of the policy. It publishes `stellar.toml`, runs SEP-10, SEP-12, SEP-31 and optionally SEP-38, receives the Stellar payment and pays out the fiat |
| Receiving client | A receiver in `receivers[]`: a supplier or contractor registered with the anchor through SEP-12 using data from the policy |
| The agent | Not a SEP-31 role. It asks the server to act; it holds no key and supplies only anchor, receiver id and amount |

## One payout, step by step

```
egress_prepare_payout(anchor, receiverId, amount)
  1  evaluate policy (allowlists, per-payout, daily, monthly)   -> audit: payout_prepared
  2  GET /info at the anchor: asset enabled? min/max? funding method offered?
  3  issuer known? (policy, else stellar.toml)
  4  indicative SEP-38 price if the receiver has a destinationAsset and the anchor supports quotes
  5  write plans/<planId>.json   (expires in 30 minutes)       -> result: planId, requiresApproval

egress_execute_payout(planId)
  6  load plan; refuse if already executed or expired
  7  evaluate policy again with current spend                  -> audit: payout_denied (if denied)
  8  if amount > approvalAbove: need an approved record        -> audit: approval_requested / approval_granted
        pending  -> return approval_required      (a human runs egress-mcp approve <planId>)
        rejected -> return denied
  9  SEP-12 PUT /customer for the receiver (and sender) unless customer ids are configured
 10  firm SEP-38 quote if applicable
 11  SEP-31 POST /transactions                                  -> audit: payout_created
 12  record the payout as submitted                             -> audit: payout_submitted   (counts toward caps from here)
 13  Stellar payment: exact amount, anchor's account and memo   -> audit: payout_paid
 14  return submitted, transactionId, stellarTransactionHash

egress_payout_status(transactionId)
 15  GET /transactions/:id                                      -> audit: payout_status_checked
```

Steps 1 to 5 never sign anything. Step 13 is the only place a signature is produced for a payment (the SEP-10 challenge
signature happens the first time an anchor is contacted).

## Two checks, and why

The policy is evaluated when the plan is prepared and again when it is executed. The second check uses the spend recorded by
then, so two plans prepared against the same remaining budget cannot both be paid beyond the cap. Execution uses the plan's
anchor, receiver, asset and amount against the policy loaded at startup.

Calls to `egress_execute_payout` inside one server process run one at a time, in arrival order, so the check and the audit
write for one payout complete before the next payout's check starts.

## Where each step leaves a record

| After step | Files written | Money state |
|---|---|---|
| 1 | audit line `payout_prepared` | Nothing happened |
| 5 | `plans/<planId>.json` | Nothing happened |
| 8 (pending) | `approvals/<planId>.json`, audit `approval_requested` | Nothing happened |
| 11 | audit `payout_created` | An anchor transaction exists in `pending_sender`; no funds sent |
| 12 | audit `payout_submitted` | Counted against the caps; plan can no longer be executed again |
| 13 | audit `payout_paid` | Stellar payment accepted by Horizon |
| 13 fails | audit `payout_pay_failed`, the error is returned | Anchor transaction open, no funds sent; budget stays counted |

The ordering at steps 11 to 13 is deliberate: the amount is counted before the payment is attempted, so a failed or ambiguous
submission can never free up budget.

## What the agent sees

| Tool | Reads | Writes |
|---|---|---|
| `egress_list_corridors` | policy, anchor `/info` | nothing |
| `egress_get_quote` | policy, SEP-38 at the anchor | nothing (a firm quote is created at the anchor and expires) |
| `egress_prepare_payout` | policy, audit log (for spend), anchor `/info` | audit line, plan file |
| `egress_execute_payout` | plan, approval, audit log | approval request, audit lines |
| `egress_payout_status` | audit log (to find the anchor), anchor | audit line |

## Approval

An approval is a JSON file keyed by the plan id. The server creates it the first time an above-threshold plan is executed, with
`status: pending` and the SHA-256 of the plan. A human reviews `plans/<planId>.json` and runs `egress-mcp approve <planId>` or
`reject <planId>`. On the next execute the server recomputes the plan hash; if it differs from the stored one the execution fails
with `approval record does not match this plan`. Details: [State files](../reference/state-files.md#approvalsplanidjson).

## SEP-31 statuses

| Status | Meaning (SEP-31) | What the server does |
|---|---|---|
| `pending_sender` | Anchor waits for the sender's Stellar payment | The state after step 11; if the anchor has not yet supplied account and memo, the SDK waits for them (up to 120 seconds by default) |
| `pending_stellar` | Anchor has seen the payment and awaits settlement | Reported by `egress_payout_status` |
| `pending_customer_info_update` | Anchor needs more SEP-12 data | Status result includes `needs` with the anchor's message and fields; a human must act |
| `pending_transaction_info_update` | Anchor needs more transaction fields | Same; no tool can answer it in this release |
| `pending_receiver` | Anchor is delivering to the receiver | Reported |
| `pending_external` | Waiting on an external system | Reported |
| `completed` | Delivered | Terminal |
| `refunded` | Returned to the sender | Terminal; the budget is not returned to the caps |
| `expired` | Timed out | Terminal |
| `error` | The anchor failed the transaction | Terminal |

## Destinations and memos

The anchor's `stellar_account_id` must be a `G...` or `M...` address; `C...` and `W...` (CAP-0084 muxed contract) addresses are
refused with an error and nothing is sent. The memo (`text`, `id` or `hash`) returned by the anchor must be present, or the
payment is refused.

## State

Everything the server remembers is in the state directory: `audit.jsonl`, `plans/` and `approvals/`. Customer ids returned by
the anchor are not stored. There is no database and no background process; the server acts only when the agent calls a tool.
