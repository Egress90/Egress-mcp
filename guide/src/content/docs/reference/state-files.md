---
title: Files it keeps
description: The plans, approvals and audit log in the state folder, with every event and how the chain works.
---

```text
.egress/
  plans/<id>.json       one prepared payout
  approvals/<id>.json   one request for approval
  audit.jsonl           what happened, one event per line
```

Back up the whole folder together. Nothing is ever deleted by the server. The files hold receiver ids, amounts and transaction
ids, but no keys, tokens or receivers' details.

:::danger
Don't edit or clear `audit.jsonl`. The daily and monthly limits are added up from it. An empty log means that nothing has been
spent.
:::

## The audit log

```json
{"ts":"2027-01-02T19:06:31.861Z","type":"payout_submitted","planId":"3cd7…","anchor":"anchor.example","receiverId":"acme","assetCode":"USDC","amount":"50","transactionId":"tx-1","prev":"9c1e…","hash":"5f0c…"}
```

| Event | When | Extra fields |
| --- | --- | --- |
| `payout_prepared` | `prepare` was called | `allowed`, `reasons` |
| `payout_denied` | The anchor's rules, or the policy at `execute`, said no | `reasons` |
| `approval_requested` | A payout began to wait | `summary`, `expiresAt` |
| `approval_granted` | An approved payout went on | `via`, `approver` |
| `payout_rejected` | A person said no | `via`, `approver` |
| `approval_expired` | Nobody decided in time | |
| `approval_webhook_failed` | The approval service didn't work | `error` |
| `payout_created` | The anchor opened the payout | `customerId`, `transactionId` |
| `payout_submitted` | Just before the payment. **This is what the limits count** | `amount`, `assetCode` |
| `payout_paid` | Stellar accepted the payment | `stellarTransactionHash` |
| `payout_pay_failed` | It didn't, or the result is unknown | `outcome`, `error`, `stellarTransactionHash` |
| `payout_customer_info_needed` | The anchor wanted more about the receiver | `customerType` |
| `payout_transaction_info_needed` | The anchor wanted more about the payout | |
| `payout_status_checked` | `status` was called | `status` |
| `payout_refunded` | Money came back to the limits | `amount`, in total so far |
| `customer_updated` | `customer update` sent details | `fields`, names only |

## How the chain works

Each line holds `prev`, the hash of the line before, and `hash`, a SHA-256 over its own content with `prev` in it. The first line
has 64 zeros as `prev`. Change, remove or move a line, and the hashes no longer agree.

The chain shows a mistake, or a careless change. It doesn't stop someone who can write to the file and knows how it is made,
because they can work out every hash again. To catch that, keep the `head` from `audit verify` somewhere else, and check
against it later. It is also how you notice lines cut off the end.

Lines from version 0.1.0 have no hash. They still count towards the limits, and the chain starts after them.

## Locks

While a file is being written, a folder with the same name and `.lock` stands next to it. If a program stops in between, the
lock is ignored after 10 seconds. `could not lock …` means that another program kept it for longer.

## Reading it

```sh
jq -r 'select(.type=="payout_submitted") | [.ts, .receiverId, .amount, .assetCode] | @tsv' .egress/audit.jsonl
```
