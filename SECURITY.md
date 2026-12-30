# Security

## Reporting

Report vulnerabilities privately through GitHub's "Report a vulnerability" button on this repository's Security tab.
Do not open a public issue.

## Scope

- The server signs payments with the configured signer. Policy checks (allowlists, caps, approval) run in the server before
  signing; tool arguments cannot change them. The policy file and state directory must be writable only by the operator.
- Approvals are files in the state directory. Anyone who can write there can approve a payout: protect it like the key.
- The development signer reads a secret from `EGRESS_SENDER_SECRET`. Use a dedicated testnet key.
- Keys and JWTs are redacted from tool errors and audit entries. The audit log is not tamper-evident yet.
- Mainnet passphrases are refused. The project is not audited.
