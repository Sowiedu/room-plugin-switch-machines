# ADR-0001: Use saved machine names in the sidebar

- **Status:** Accepted
- **Date:** 2026-12-27
- **Area:** Sidebar
- **Related:** none

## Context

Settings saves a host name. Desktop and Connect can keep returning the operating system name after a rename.

## Decision

Read host names at startup, on host changes, and after reconnection. Match the viewed computer to the server's primary host. Match other computers by the host IDs that Connect provides. Keep using the computer handle to switch.

## Consequences

A rename updates the label and tooltip without a restart. A computer without a matching host keeps its Desktop or Connect name.

## Alternatives considered

Refreshing the desktop list can return the old name. Matching by name fails when two computers have the same name.

## Evidence

Cloudroom 224 sends a host-connected change after a successful rename. The [browser test](../../tests/rename.html) replays the old desktop list after a rename.
