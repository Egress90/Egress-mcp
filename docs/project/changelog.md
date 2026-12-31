# Changelog

## 0.1.0 (unreleased)

- MCP server (stdio) with `egress_list_corridors`, `egress_get_quote`, `egress_prepare_payout`, `egress_execute_payout`, `egress_payout_status`.
- Policy file: allowlisted anchors, assets and receivers; per-payout, daily and monthly caps per asset; approval threshold.
- File-based human approval (`egress-mcp approvals|approve|reject`) bound to a plan hash.
- Append-only audit log with redaction.
- Tests through an in-memory MCP client against a local mock anchor and Horizon.
- Documentation: standalone GitBook-compatible `docs/` (`.gitbook.yaml`, `SUMMARY.md`) with quick start, client setup, guides per reader, tool, policy, CLI and state-file references, threat model, compatibility, limitations, FAQ, troubleshooting and developer guide.
