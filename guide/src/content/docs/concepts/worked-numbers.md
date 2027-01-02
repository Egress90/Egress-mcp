---
title: Limits with real numbers
description: Example payouts run through a policy, with the exact answer for each, to show where every limit begins and ends.
---

Every answer on this page came from running the code of version 0.2.0. The policy is:

```yaml
limits:
  perPayout:     { USDC: "500" }
  daily:         { USDC: "1000" }
  monthly:       { USDC: "5000" }
  approvalAbove: { USDC: "200" }
```

## One payout

| Amount | Spent before | Answer |
| --- | --- | --- |
| 150 | nothing | Allowed |
| 200 | nothing | Allowed. "Above 200" doesn't include 200 |
| 200.0000001 | nothing | Allowed, after approval |
| 500 | nothing | Allowed, after approval. A limit includes its own number |
| 500.0000001 | nothing | `amount exceeds the per-payout cap of 500 USDC` |
| 200 | 800 today | Allowed: 800 + 200 is exactly 1000 |
| 300 | 800 today | `daily cap of 1000 USDC would be exceeded (already 800)` |
| 50 | 4950 this month | Allowed: exactly 5000 |
| 100 | 4950 this month | `monthly cap of 5000 USDC would be exceeded (already 4950)` |
| 0 | nothing | `amount must be greater than zero` |
| 1.12345678 | nothing | `Invalid amount "1.12345678": use a positive decimal with at most 7 decimal places` |

Amounts are whole numbers of the smallest Stellar unit, 0.0000001, so nothing is rounded.

## A day

The same policy, in order:

| Payout | Spent before | Answer |
| --- | --- | --- |
| 150 | 0 | Allowed |
| 300 | 150 | Allowed, after approval |
| 500 | 450 | Allowed, after approval |
| 100 | 950 | `daily cap of 1000 USDC would be exceeded (already 950)` |
| 50 | 950 | Allowed |
| 1 | 1000 | `daily cap of 1000 USDC would be exceeded (already 1000)` |

An agent that splits 1,500 into small payouts still stops at 1,000. It could make ten payouts of 100 without asking anyone,
though. If that worries you, lower the daily limit: `approvalAbove` looks at one payout at a time.

## Calendar or rolling

`limits.window` says what a day is.

| Payouts so far | Now | `calendar` (default) | `rolling` |
| --- | --- | --- | --- |
| 900 at 23:00 UTC | 01:00 UTC, two hours later | 0 spent, so 1000 left | 900 spent, so 100 left |
| 900 at 09:00 UTC | 09:00 UTC the next day | 0 spent, so 1000 left | 0 spent, so 1000 left |

With `calendar`, up to twice the daily limit can leave within a few minutes around midnight UTC. `rolling` closes that gap. A
month is always the calendar month in UTC.

## A limit for one receiver

Give a receiver its own limits, and both sets apply. With `limits: { perPayout: "100", daily: "250" }` on `acme`:

| Amount | Sent to acme today | Answer |
| --- | --- | --- |
| 150 | 0 | `amount exceeds the per-payout cap of 100 USDC for receiver acme` |
| 100 | 200 | `daily cap of 250 USDC for receiver acme would be exceeded (already 200)` |
| 50 | 200 | Allowed |

## A refund

A payout of 300 is made on Monday, and the anchor refunds 120 on Wednesday. The server notices when someone asks for the
status:

| Day | Counted for that day |
| --- | --- |
| Monday | 180, no longer 300 |
| Wednesday | No change |
| The month | 180 |

An anchor can never give back more than was sent, and asking twice doesn't count it twice.

## The fee

The limits count what you send to the anchor. The anchor's fee comes out of that amount or is added to it, by its own rules;
[the SDK's page](https://egress90.github.io/Egress-sdk/concepts/worked-numbers/) has examples. The Stellar network fee,
0.00001 XLM per payment, isn't counted.
