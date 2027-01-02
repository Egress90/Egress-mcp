---
title: Make a release
description: The steps a maintainer follows, from the version number to the GitHub release.
---

1. Release the [SDK](https://egress90.github.io/Egress-sdk/developer/release-checklist/) first, if the server needs a newer one.
2. Check that `main` has passed every check.
3. Run `npm run demo` and read the output.
4. Connect the server to an agent app, with a test key, and ask for the corridors.
5. Run `npm audit`. Fix what affects the server, and explain the rest in the release.
6. Set the version in `package.json` and `package-lock.json`, and put the changes in `CHANGELOG.md` and on the
   [changelog page](../project/changelog.md).
7. Update the numbers in these docs that come from a run: tests, versions and messages.
8. Merge, then make the release with the tag `v<version>` and the text from the changelog.

Below 1.0, a change that can stop an old policy or log from working raises the middle number. Everything else raises the last
one.

The package isn't published to npm. That needs a published SDK first, so that `package.json` can name a version and not a
folder.
