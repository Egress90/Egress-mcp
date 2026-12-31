# Testing

Vitest 5, `include: ["test/**/*.test.ts"]`, 20-second per-test timeout (`vitest.config.ts`). No test calls a public network.

```sh
npm test                                   # everything
npx vitest run test/policy.test.ts         # one file
npx vitest run -t "approves"               # by test name
```

Result on 2026-12-31: `Test Files 2 passed (2)`, `Tests 19 passed (19)`.

## Suites

| File | Tests | What it covers |
|---|---|---|
| `test/policy.test.ts` | 7 | `toStroops`/`fromStroops` round trip and rejections (8 decimals, negative); `evaluate`: allowed inside every cap, approval above the threshold, per-payout denial, daily and monthly caps given spend so far, unknown receivers, anchors and assets; `parsePolicy`: fails closed without a per-payout cap and refuses the public passphrase |
| `test/service.test.ts` | 12 | Through an in-memory MCP client: the five tool names; corridors with the anchor's funding methods and the caps; prepare, execute and status end to end with the audit entries `payout_prepared`, `payout_created`, `payout_submitted`, `payout_paid`; refusing a second execution; denial of unknown receivers and over-cap amounts before touching the anchor; the daily cap enforced from the audit log (four payouts of 100 against a cap of 400, then 1 denied); hold above the threshold until approval, with the Horizon submission count unchanged while pending; a rejected plan not paid; anchor minimums at prepare time; quotes in the receiver's currency and a firm quote used on execution; `customer_info_needed` without paying; no secrets or tokens in the audit log |

## Helpers

- `test/anchor.ts` `startMockAnchor(options)`: an HTTP server on `127.0.0.1:<random port>` serving `/.well-known/stellar.toml`
  (with `SIGNING_KEY`, `WEB_AUTH_ENDPOINT`, `DIRECT_PAYMENT_SERVER`, `ANCHOR_QUOTE_SERVER`, `KYC_SERVER` and a `USDC`
  currency), SEP-10 `/auth` (real challenge transactions built with `WebAuth.buildChallengeTx`), `/sep31/info`,
  `/sep31/transactions`, `/sep12/customer` and `/sep38/price` and `/sep38/quote`. Options: `quotesSupported`,
  `customerInfoNeeded`, `status`, `min`, `max`. It exposes `url`, `host`, `txs`, counters `customerPuts` and `quotes`, and `close()`.
  Its prices and fees are fixed fictional values.
- `test/horizon.ts` `startHorizonStub()`: serves any account on `GET` and accepts any submission on `POST`, counting
  `submissions` and always returning the hash `ffff...ffff` (64 `f`).
- In `service.test.ts`, `policy(host, horizonUrl, receiverExtra)` builds a policy with caps `perPayout 500`, `daily 400`,
  `approvalAbove 100`, `connect(policy)` links a client to a new service over an in-memory transport, and `call(name, args)`
  parses the JSON text result.

## Writing a test

1. For policy semantics add a case to `policy.test.ts`; `evaluate` is pure.
2. For tool behaviour use `connect` and `call`, create a fresh state directory per test (`beforeEach` does this), and assert on
   the JSON result and on `service.audit.entries()`.
3. Compare Horizon submission counts to a baseline taken inside the test, because the stand-in is shared across tests.
4. To exercise an anchor response the mock does not offer, add an option to `startMockAnchor`.
5. Never weaken an assertion to pass; fix the cause.

## Not covered by automated tests

- `src/bin.ts` (stdio entry and the approval commands). For this documentation it was exercised manually: usage text and exit codes,
  starting without `EGRESS_POLICY` or `EGRESS_SENDER_SECRET`, `approvals` on an empty directory, `approve` for an unknown id, and a
  stdio session listing the tools and calling three of them.
- A payout against a live anchor and real Horizon.
- Concurrent processes sharing a state directory.
- Plan expiry (verified manually with a one-minute lifetime and an advanced clock) and behaviour on Node 20.
