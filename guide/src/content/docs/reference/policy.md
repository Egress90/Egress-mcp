---
title: The policy file
description: Every key in the policy, what it accepts, what happens without it, and a complete example.
---

The policy is a YAML file that only people edit. `EGRESS_POLICY` points to it. The server reads it once, at the start.

**Anything it doesn't understand is refused.** An unknown key, a limit for an asset you don't use, a receiver listed twice:
the server prints what is wrong and doesn't start. Check a file with `egress-mcp policy check`.

## A complete example

```yaml
network:
  passphrase: "Test SDF Network ; September 2015"
  horizonUrl: "https://horizon-testnet.stellar.org"

anchors:
  - domain: anchor.example
    asset:
      code: USDC
      issuer: GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
    senderCustomerId: "your id at the anchor"

limits:
  perPayout:     { USDC: "500" }
  daily:         { USDC: "1000" }
  monthly:       { USDC: "5000" }
  approvalAbove: { USDC: "200" }
  window: rolling

approval:
  timeoutMinutes: 120

receivers:
  - id: acme-supplier
    label: Acme Supplies Ltd
    anchor: anchor.example
    customerId: "their id at the anchor"
    destinationAsset: "iso4217:EUR"
    fundingMethod: SEPA
    limits:
      perPayout: "300"
      daily: "600"
```

Write amounts in quotes. `perPayout: { USDC: 500 }` is refused with `expected string, received number`, because YAML numbers can
lose digits.

## `network`

| Key | Default | Meaning |
| --- | --- | --- |
| `passphrase` | The Stellar test network | Must match the anchor's network. The public network's passphrase is refused |
| `horizonUrl` | `https://horizon-testnet.stellar.org` | The Horizon server that takes the payment |

## `anchors`

At least one. Each domain once.

| Key | Needed | Meaning |
| --- | --- | --- |
| `domain` | Yes | The anchor's home domain, without `https://` |
| `asset.code` | Yes | What you send. One asset per anchor |
| `asset.issuer` | No | Its issuer. Without it, the server takes the one from the anchor's `stellar.toml`. Set it, so that the anchor's file can't change which asset you send |
| `senderCustomerId` | No | Your own customer id at the anchor |
| `senderFields` | No | Or your details, sent to the anchor before each payout |

## `limits`

Each limit is a list of asset codes and amounts, with at most 7 decimal places.

| Key | Needed | Meaning |
| --- | --- | --- |
| `perPayout` | Yes, for every anchor's asset | The most in one payout |
| `daily` | No | The most in a day |
| `monthly` | No | The most in a calendar month, in UTC |
| `approvalAbove` | No | A payout above this waits for a person. Without it, **nothing** waits |
| `window` | No | `calendar`, the default: a day is the UTC date. `rolling`: a day is the last 24 hours |

Limits are for one asset across all anchors. Two anchors that both take USDC share the same daily USDC limit, whatever the
issuer.

[Limits with real numbers](../concepts/worked-numbers.md) shows where each one begins and ends.

## `approval`

| Key | Needed | Meaning |
| --- | --- | --- |
| `timeoutMinutes` | No | How long a person has. Above 0, at most 10,080 |
| `webhook.url` | No | Where requests for approval are sent |
| `webhook.decisionUrl` | With `url` | Where the decision is read. Must contain `{id}` |

Both addresses must use HTTPS, except on your own machine. With a webhook, `EGRESS_APPROVAL_SECRET` must be set. See
[Approvals](../guides/approvals.md).

## `receivers`

At least one. Each id once.

| Key | Needed | Meaning |
| --- | --- | --- |
| `id` | Yes | The name the agent uses. Letters, digits, `_`, `.` and `-` |
| `label` | No | A name for people. The agent sees it |
| `anchor` | Yes | One of the domains above |
| `customerId` | This or `fields` | Their customer id at the anchor |
| `fields` | This or `customerId` | Their details, by the names in SEP-9, such as `first_name`. Sent to the anchor before each payout |
| `destinationAsset` | No | What they receive, such as `iso4217:EUR` |
| `fundingMethod` | No | How they receive it, by the anchor's own name |
| `limits.perPayout`, `limits.daily` | No | Limits for this receiver, on top of the shared ones |

`fields` holds personal details in plain text. Prefer `customerId` where you can, and let nobody else read the file. The agent
never sees `fields` or `customerId`.

## Every message

| Message | Do this |
| --- | --- |
| `Unrecognized key: "…"` | Fix the spelling or the indentation |
| `limits.perPayout.X is required (the policy fails closed without a cap)` | Add a limit for that asset |
| `limits.daily.X matches no anchor asset` | Check the asset code. Nothing would be limited by this line |
| `positive decimal with at most 7 decimal places` | Write the amount like `"500"` or `"0.5"` |
| `expected string, received number` | Put quotes around the amount |
| `anchor X is listed twice`, `receiver X is listed twice` | Remove one |
| `receiver X references unknown anchor Y` | Add the anchor, or fix the domain |
| `receiver X needs customerId or fields` | Add one of them |
| `must use https (http is accepted for localhost only)` | Fix the webhook address |
| `must contain {id}` | Add `{id}` to `decisionUrl` |
| `Mainnet is not enabled in this release` | Use the test network |
