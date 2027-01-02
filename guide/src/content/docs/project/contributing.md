---
title: Contribute
description: How to pick an issue, make a change and get it merged.
---

## Pick something

Open work is in [the issues](https://github.com/Egress90/Egress-mcp/issues). Each has a summary, acceptance criteria and the
parts it touches. Comment before you start, so two people don't do the same work. Work on the payment itself is in
[Egress-sdk](https://github.com/Egress90/Egress-sdk/issues).

You don't need an issue to fix a typo or a wrong statement in these docs.

## Make the change

1. Fork the repository and make a branch.
2. [Set up](../developer/setup.md), and run the tests once before you change anything.
3. Write a test that fails, then make it pass. [Add a feature](../developer/adding-features.md) shows the steps.
4. Update the page of these docs that describes the behaviour, and add a line to `CHANGELOG.md`.
5. Run what the checks run:

   ```sh
   npm run typecheck && npm run lint && npm test
   ```

6. Open a pull request that says `Closes #<number>`.

## What gets merged

- One change per pull request, with [Conventional Commits](https://www.conventionalcommits.org): `feat(policy): …`,
  `fix(audit): …`, `docs: …`.
- Tests that fail without your change and need no network.
- A new check that refuses by default.

## What doesn't

- A tool argument that loosens a limit, adds a receiver or approves anything.
- Anything that lets a payout go on when the server isn't sure what was spent.
- Details of receivers in a tool's answer, in the log or in an error.
- A new runtime dependency without a reason in the pull request.
- Keys, tokens, a `policy.yaml` or a state folder.

## Stellar Wave

Some issues carry a Wave label. They belong to the
[Stellar Wave Program on Drips](https://www.drips.network/wave/stellar), and its
[terms](https://docs.drips.network/wave/terms-and-rules/) apply to work on them. Ask for the issue there first.

## Who decides

The maintainer, [cjay](https://github.com/Cjay-Cyber-2), reviews and merges. Questions are welcome in an issue or on
[Telegram](https://t.me/cjstixx12).
