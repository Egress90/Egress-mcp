---
title: Changelog
description: What changed in each version of the server, and what to do when you update.
---

The same list is in [`CHANGELOG.md`](https://github.com/Egress90/Egress-mcp/blob/main/CHANGELOG.md).

## 0.2.0

### Added

- Approval through a webhook of your own, signed in both directions.
- A time limit for approvals.
- A log in which each line is chained to the one before, and `audit verify`.
- Limits for one receiver, and a daily limit over the last 24 hours.
- Refunded payouts come back to the limits.
- `customer update`, to send details an anchor asked for.
- `EGRESS_SIGNER_MODULE`, to sign with a key service.
- `policy check`.
- `npm run demo`, and an example of an approval service.

### Changed

- Unknown keys, doubles and limits for unused assets in the policy are refused.
- A damaged log line stops payouts.
- Payouts are checked by SDK 0.2.0 before they are paid. A failed payment is logged with its outcome.
- `execute` handles one payout at a time.
- Node.js 22.12 or later is required.

### When you update from 0.1.0

- Run `egress-mcp policy check` before you restart.
- Update and build the SDK first.

## 0.1.0

The first version: five tools, the policy file, approval on the command line and the audit log.
