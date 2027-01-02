# Contribute to Egress-mcp

The full guide is at [egress90.github.io/Egress-mcp/project/contributing](https://egress90.github.io/Egress-mcp/project/contributing/).
This page is the short version.

1. Pick an [issue](https://github.com/Egress90/Egress-mcp/issues) and comment on it before you start.
2. Fork the repository, make a branch, and set up with Node.js 22.12 or later. The SDK must sit next to it:

   ```sh
   git clone https://github.com/Egress90/Egress-sdk ../Egress-sdk
   (cd ../Egress-sdk && npm ci && npm run build)
   npm ci
   npm test
   ```

3. Write a test that fails without your change. Use the MCP client and the stand-ins in `test/`, not the network.
4. Update the page in `guide/src/content/docs/` that describes the behaviour, `policy.example.yaml` if it applies, and
   `CHANGELOG.md`.
5. Run what the checks run:

   ```sh
   npm run typecheck && npm run lint && npm test
   ```

6. Open a pull request that says `Closes #<number>`, with one change in it. Commit messages follow
   [Conventional Commits](https://www.conventionalcommits.org).

## Rules

- A tool argument never loosens a limit, adds a receiver or approves anything.
- When in doubt, refuse the payout.
- Receivers' details stay out of answers, errors and the log.
- Never commit a key, a `policy.yaml` or a state folder.
- Give a reason in the pull request for any new runtime dependency.

Report security problems [in private](SECURITY.md), not in an issue.
