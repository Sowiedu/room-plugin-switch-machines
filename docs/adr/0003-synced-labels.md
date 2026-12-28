# ADR-0003: Sync switcher labels over an existing SSH connection

- **Status:** Accepted
- **Date:** 2026-12-28
- **Area:** Sidebar
- **Related:** [ADR-0001](0001-machine-names.md), [ADR-0002](0002-local-release-updates.md)

## Context

A computer can appear in Connect without a matching host in Settings. The switcher needs a consistent label for the same computer from either side, including when the computer is offline.

## Decision

Right-click edits the label in its button. Use the Connect handle to match edits. Prefer the custom label over the name from ADR-0001. Resetting a label records an empty name and an edit time.

One computer opens a two-way SSH connection to the other's [helper](../../scripts/peer.mjs). Each plugin saves a local copy outside the installation folder. On connection and after edits, merge by the latest timestamp for each handle. Break timestamp ties by name so both computers agree. Notify the sidebar through the plugin's realtime channel.

## Consequences

The initiating computer needs an SSH host alias. Its peer needs Node.js and the dedicated path installation. The plugin retries disconnected sessions. Labels update locally even if the other computer is unreachable. Clock differences can affect concurrent edits.

## Alternatives considered

Local Settings names can differ by computer. Browser storage stays on one device. A test in the shared folder did not propagate in either direction.

## Evidence

The [browser test](../../tests/rename.html) covers inline edits, resets, failed saves, incoming edits and switching. The [sync tests](../../tests/sync.test.mjs) cover persistence and merging. A live edit and reset reached both macOS and Windows.
