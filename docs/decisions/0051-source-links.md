# 0051 Identify the running source and the upstream base

Date 2027-01-01

## Context

This repository and upstream both report package version 2.5.0. The upstream tag, the commit we started from and the version running on a particular server can all differ. A GitHub branch can move after a deployment.

## Decision

Keep the repository, default branch and original [upstream commit](https://github.com/woosal1337/my-tesla/commit/5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66) in [project.ts](../../src/lib/project.ts). The base is already in this repository’s history. Compare it to the chosen revision in this repository, so GitHub can show the changes without requiring a fork network.

The web Settings page reads `SOURCE_REVISION` on the server. It accepts a full 40-character hexadecimal Git commit ID and generates the tree, comparison and license links together. Show seven characters for readability. Use the full ID in the URLs. When the value is absent or malformed, label the branch fallback explicitly. Never turn the raw input into a link.

The [image workflow](../../.github/workflows/image.yml) passes the checked-out commit to the [Dockerfile](../../Dockerfile). For local builds, follow [Installation](../installation.md#container-image). The working tree must match the advertised commit. This value identifies a revision supplied by the builder. It does not verify the build.

## Consequences

Settings makes no GitHub API call. Only following a link opens GitHub, without a referrer. Keeping the upstream base fixed makes changes since the original split easy to inspect. A branch link can move, a local commit may be unpublished, and a private repository requires access. An operator serving a modified build must make the exact corresponding source available to its remote users. Check the links as an intended user before sharing. See [AGPL section 13](https://opensource.org/license/agpl-3.0) and the [publication checklist](../publishing.zh-CN.md).
