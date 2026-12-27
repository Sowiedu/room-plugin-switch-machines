# ADR-0002: Update dedicated local installations from stable GitHub releases

- **Status:** Accepted
- **Date:** 2026-12-27
- **Area:** Distribution
- **Related:** none

## Context

Cloudroom loads each computer's plugin from a local folder. Publishing a release leaves those files in place. Patrick asked for automatic updates on both machines.

## Decision

Each machine runs [the updater](../../scripts/update-local.cjs) in its own local Cloudroom script loop every five minutes. The loop follows the latest stable GitHub release of this repository. It skips versions at or below the installed version.

The updater builds the release separately, keeps the previous folder, then reloads Switch machines. If the reload fails or reports the wrong version, it restores the previous folder and reloads it.

## Consequences

Each machine checks independently when awake with Cloudroom running. Publishing a stable release authorizes its code to run with plugin permissions on both computers. Pause **Auto-update Switch machines** in Loops to stop updates on one computer.

The loop stores a copy of the script. After changing the updater, refresh each loop with the following command from the repository.

```sh
room-cli loop update <loop-id> --project proj_personal --script-file scripts/update-local.cjs
```

## Alternatives considered

A pinned Git tag stays on that version. Cloudroom requires approval for managed plugin updates. A local script can build and reload the existing path installation without changing how other users install the plugin.

## Evidence

The Windows loop upgraded v0.3.2 to v0.3.3. A second check left the plugin running. A forced reload failure in a disposable copy on macOS restored v0.3.2.
