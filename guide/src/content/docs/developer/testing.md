---
title: Tests
description: What is tested, how the stand-ins work, and what no test covers.
---

`npm test` builds the server and runs 66 tests in a few seconds, without a network.

| File | What it covers |
| --- | --- |
| `policy` | Every limit at its edge, and a table of wrong policy files |
| `service` | The tools through an MCP client: payouts, approval, refunds, customer details, no secrets in the log |
| `webhook` | Signed requests and decisions, and every kind of wrong answer |
| `audit` | Changed, moved and removed lines, and logs from 0.1.0 |
| `cli` | The real server and its commands, started as separate programs |

## The stand-ins

`test/anchor.ts` is a small anchor with real SEP-10 sign-in. Its prices and ids are fixed and mean nothing. `test/horizon.ts`
answers like Horizon for one account and accepts payments without a network. Options let a test make them misbehave, such as an
anchor that wants more details, or one that reports a refund.

The clock is an option of the service, so a test can move to the next day without waiting.

## Write one

1. Use the MCP client, as in `service.test.ts`, rather than the service directly. That is what an agent sees.
2. Check what the anchor received. For a refusal, check that it received nothing.
3. Test both sides of an edge: exactly the limit, and 0.0000001 more.
4. Run the test without your change, and see it fail.

## What no test covers

- A real anchor.
- A particular agent app, or what a language model does with the tools.
- Two servers on one folder, which isn't supported.
- A full disk.
