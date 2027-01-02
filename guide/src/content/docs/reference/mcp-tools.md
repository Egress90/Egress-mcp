---
title: The five tools
description: What each tool takes, what it returns, and the errors an agent can meet.
---

Each tool returns one text block with JSON in it. An error has `isError: true` and a sentence of text, with keys and tokens
taken out. Amounts are always text, such as `"50"`.

## `egress_list_corridors`

Takes nothing. Returns one entry per anchor in the policy.

```json
[
  {
    "anchor": "anchor.example",
    "assetCode": "USDC",
    "enabled": true,
    "anchorInfo": { "enabled": true, "quotes_supported": true, "min_amount": 1, "max_amount": 10000 },
    "receivers": [{ "id": "acme", "label": "Acme Supplies Ltd" }],
    "caps": { "perPayout": "500", "daily": "1000", "monthly": "5000", "approvalAbove": "200", "window": "calendar" }
  }
]
```

`anchorInfo` is the anchor's own SEP-31 answer. If an anchor can't be reached, its entry has `error` in place of `enabled` and
`anchorInfo`, and the others still show.

## `egress_get_quote`

| Input | | |
| --- | --- | --- |
| `anchor` | Needed | The domain from the corridor list |
| `receiverId` | Needed | The receiver's id |
| `amount` | Needed | What you would send |
| `firm` | Optional | `true` asks for a quote that the anchor must keep to until it expires |

Returns `{ "firm": false, "price": … }` or `{ "firm": true, "quote": … }`, with the anchor's SEP-38 answer inside. It works only
for a receiver with a `destinationAsset`.

You don't need it before a payout: `execute` asks for its own firm quote.

## `egress_prepare_payout`

Takes `anchor`, `receiverId` and `amount`. Pays nothing.

```json
{
  "planId": "3cd79579-e291-4946-9e44-1d9c27932f9c",
  "allowed": true,
  "requiresApproval": true,
  "reasons": [],
  "plan": {
    "id": "3cd79579-e291-4946-9e44-1d9c27932f9c",
    "createdAt": "2027-01-02T19:06:31.861Z",
    "expiresAt": "2027-01-02T19:36:31.861Z",
    "anchor": "anchor.example",
    "receiverId": "acme",
    "assetCode": "USDC",
    "assetIssuer": "G…",
    "amount": "300",
    "anchorLimits": { "min": 1, "max": 10000 }
  }
}
```

The plan also holds `destinationAsset`, `fundingMethod` and `indicativePrice`, where they apply. When `allowed` is `false` there
is no plan, and `reasons` says why:

| Reason | Who can fix it |
| --- | --- |
| `amount exceeds the per-payout cap of …`, `daily cap of …`, `monthly cap of …` | A person, in the policy. Or wait for the next day or month |
| `receiver … is not allowlisted`, `anchor … is not allowlisted` | A person, in the policy |
| `receiver … is not registered with anchor …` | The agent: use the receiver's own anchor |
| `amount must be greater than zero`, `Invalid amount "…"` | The agent |
| `amount is below the anchor minimum of …`, `above the anchor maximum of …` | The agent, with another amount |
| `… does not accept … in SEP-31 /info` | Nobody here. The anchor has it switched off |
| `funding method … is not offered by the anchor` | A person, in the policy |
| `no issuer known for …; set anchors[].asset.issuer` | A person, in the policy |

## `egress_execute_payout`

Takes `planId`. This is the tool that pays. It returns one of five answers:

| `status` | Also holds | Meaning |
| --- | --- | --- |
| `submitted` | `transactionId`, `stellarTransactionHash`, `amount`, `assetCode` | The payment is on Stellar. The receiver isn't paid yet |
| `approval_required` | `approvalId`, `how`, `expiresAt` | A person must decide. Call again with the same plan afterwards |
| `denied` | `reasons` | The policy or a person said no |
| `customer_info_needed` | `customerType`, `message` | The anchor wants more about the receiver. A person adds it to the policy |
| `transaction_info_needed` | `fields` | The anchor wants more about this payout |

| Error | Meaning |
| --- | --- |
| `plan … was already executed` | It was used. Ask for the status |
| `plan … expired; prepare a new one` | Too late |
| `unknown plan …`, `invalid plan id` | Not a plan of this server |
| `approval record does not match this plan` | The plan or the approval was changed after it was made. Nothing is paid |
| Anything else | The anchor or Stellar refused, or didn't answer. **Don't pay again** before a person has [looked at the log](errors.md#after-a-payment-fails) |

## `egress_payout_status`

Takes `transactionId`, which must be from a payout this server made.

```json
{
  "transaction": { "id": "tx-1", "status": "completed", "amount_in": "50", "amount_out": "49" }
}
```

`transaction` is the anchor's SEP-31 record, with its own fields. The
[SDK's page on states](https://egress90.github.io/Egress-sdk/concepts/states/) explains every status. When the anchor needs
something, `needs` holds `action`, a sentence for the person; `message`, in the anchor's words; and `fields`.

Asking also updates the limits if the anchor reports a refund.
