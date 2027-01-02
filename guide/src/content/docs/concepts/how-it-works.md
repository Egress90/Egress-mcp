---
title: How it works
description: What happens between an agent's request and the payment, which checks run when, and what is written down.
---

A payout takes two calls. **Prepare** checks the request and writes a plan. **Execute** checks everything again and pays. The
gap between them gives a person the chance to look.

```mermaid
sequenceDiagram
  participant Agent
  participant Server
  participant Person
  participant Anchor
  participant Stellar
  Agent->>Server: prepare (anchor, receiver, amount)
  Server->>Server: check the policy
  Server->>Anchor: what do you accept?
  Server-->>Agent: plan id, or the reasons for a no
  Agent->>Server: execute (plan id)
  Server->>Server: check the policy again
  opt above approvalAbove
    Server-->>Agent: approval_required
    Person->>Server: approve
    Agent->>Server: execute (same plan id)
  end
  Server->>Anchor: open the payout
  Server->>Server: count the amount against the limits
  Server->>Stellar: pay
  Server-->>Agent: submitted
```

## Prepare

1. **The policy.** The anchor, the asset and the receiver must be on the list, and the amount must fit every limit. A refusal
   lists every reason at once, and no one outside your machine is contacted.
2. **The anchor.** Does it accept the asset now? Is the amount inside its own limits? Does it offer the receiver's payout
   method?
3. **The plan.** It is saved under a random id, and works for 30 minutes or for the approval time, whichever is longer.

If the receiver is paid in another currency and the anchor gives prices, the plan holds an estimate.

## Execute

1. A plan that was used or has run out is refused.
2. The policy is checked again, with what was spent in the meantime.
3. Above `approvalAbove`, [a person must approve](../guides/approvals.md). The approval belongs to this exact plan: the server
   compares a hash of it.
4. The receiver is registered with the anchor, unless the policy has a customer id. With a currency change, the server asks
   for a firm quote.
5. The anchor opens the payout and names the account and memo.
6. **The amount is counted** against the limits. This comes before the payment on purpose: if the program stops in between,
   your limits err on the safe side.
7. The SDK [checks the anchor's record](https://egress90.github.io/Egress-sdk/concepts/how-it-works/), signs and pays.

One server handles one `execute` at a time, so two calls can't both use the last of a limit.

## Where the limits come from

The server keeps no totals. It adds them up from the audit log each time, so the log is the single record of what was spent.
That is why a damaged line stops all payouts, instead of being skipped.

Money comes back to a limit in two cases, which the server notices when someone asks for the status:

- The anchor reports a refund. The refunded amount comes back.
- The anchor ends the payout, and the payment is known not to have happened.

It comes back to the day on which the payout was made. A refund today for a payout last week doesn't raise today's limit.

## When the answer is unclear

If Stellar doesn't say whether the payment went through, the log says `payout_pay_failed` with the outcome `unknown`, the
amount stays counted, and the plan can't be used again. A person should look up the hash before anyone pays again.
[Errors](../reference/errors.md#after-a-payment-fails) shows how.
