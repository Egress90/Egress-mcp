# Architecture and repository layout

```
Egress-mcp/
  src/
    bin.ts        entry point (shebang): serve over stdio, and the approvals / approve / reject commands
    server.ts     createServer: registers the five tools, zod input schemas, error wrapping with redaction
    service.ts    EgressService: listCorridors, getQuote, preparePayout, executePayout, payoutStatus; plans; serialisation
    policy.ts     PolicySchema (zod), parsePolicy, loadPolicy, evaluate (pure), DEFAULT_HORIZON
    money.ts      toStroops, fromStroops (bigint, 7 decimals)
    audit.ts      AuditLog: append (redacted JSON Lines), entries, spent
    approval.ts   ApprovalStore (JSON files), hashPlan (SHA-256)
    signer.ts     signerFromEnv (EGRESS_SENDER_SECRET), re-exports the SDK Signer type
    index.ts      public exports (everything except bin.ts)
  test/
    anchor.ts            local mock anchor: stellar.toml, SEP-10, SEP-12, SEP-31, SEP-38
    horizon.ts           Horizon stand-in
    policy.test.ts       money, evaluate, policy loading
    service.test.ts      the five tools through an in-memory MCP client
  policy.example.yaml    documented example policy (also shipped in the package)
  scripts/create-issues.sh   creates GitHub issues from docs/wave-issues.md
  docs/                  this documentation
```

## Request path

```
MCP client --JSON-RPC--> McpServer (server.ts)
                           zod validation of arguments
                           run(): result -> JSON text | error -> redacted message, isError
                              |
                          EgressService (service.ts)
                              |-- evaluate(policy, request, audit.spent())      pure
                              |-- EgressClient(anchor) from @egress90/sdk       one per anchor, JWT cached
                              |-- AuditLog / ApprovalStore / plans/ files
```

## Modules

- **`policy.ts`** holds the schema (including `superRefine` rules: receivers must reference an anchor and carry `customerId` or
  `fields`; every anchor asset needs a `limits.perPayout` cap) and `evaluate`, a pure function from
  `(policy, request, spent)` to `{ allowed, requiresApproval, reasons }`. `parsePolicy` additionally refuses the public network
  passphrase.
- **`money.ts`** is the only place that parses amounts. Everything else compares bigint stroops.
- **`service.ts`** orchestrates. `preparePayout` evaluates the policy, asks the anchor for `/info`, checks limits and issuer, and
  writes a plan. `executePayout` chains calls on a promise (`this.chain`) so two executions in one process never interleave; it
  re-evaluates, handles approval, then does the SEP-12, SEP-38 and SEP-31 calls and the payment, writing audit entries in the
  order `payout_created`, `payout_submitted`, `payout_paid`. Errors from the SDK that mean "the anchor needs more" become result
  statuses; everything else is thrown.
- **`audit.ts`** appends redacted JSON lines and computes `spent` by scanning `payout_submitted` entries.
- **`approval.ts`** stores one JSON file per request; ids are restricted to `A-Za-z0-9-`; `decide` only changes `pending` records.
- **`server.ts`** holds the tool names, titles, descriptions and schemas; the tool handlers only call the service.
- **`bin.ts`** reads `EGRESS_POLICY`, `EGRESS_SENDER_SECRET` and `EGRESS_STATE_DIR` and wires them to the service and a stdio
  transport; the three approval commands need only the state directory.

## Design rules

1. Policy checks run in the server before anything is signed and cannot be changed by tool arguments.
2. The agent supplies only anchor, receiver id, amount, plan id and transaction id.
3. Fail closed: no `perPayout` cap, no start; unknown anchors, assets and receivers are denied; mainnet is refused.
4. State is plain files so operators can read it. Write the audit entry before the action it describes when the action can fail
   ambiguously (`payout_submitted` precedes the Stellar payment).
5. Redact every audit line and every tool error.
6. Tests go through the MCP client, not around it.

## Dependencies

| Dependency | Use |
|---|---|
| `@egress90/sdk` | The anchor protocol client (`EgressClient`), `Signer`, `redact`, `isLoopback`, error classes |
| `@modelcontextprotocol/sdk` | `McpServer`, stdio transport (server); `Client` and `InMemoryTransport` (tests) |
| `@stellar/stellar-sdk` | Network passphrases (`Networks`) |
| `yaml` | Parse the policy file |
| `zod` | Policy schema and tool input schemas |

For the SDK's own structure see the
[SDK architecture page](https://github.com/Egress90/Egress-sdk/blob/main/docs/developer/architecture.md).
