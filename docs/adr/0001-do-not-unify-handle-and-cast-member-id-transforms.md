# ADR-0001: Do not unify SceneScript handle generation and Cast Member ID generation

**Status**: Accepted  
**Date**: 2026-05-23

## Context

Two slug-style string transforms exist in the codebase:

- `toHandle(name)` in `src/mastra/workflows/visual-novel-director.ts` — converts a Character's prose name into a SceneScript handle (e.g. `"Harry Potter"` → `"harry_potter"`).
- `slugifyId(name)` in `src/lib/resolution.ts` — converts a name into a Cast Member ID when creating a new Asset Library entry.

These look like duplicates and have already diverged slightly (`toHandle` strips leading/trailing underscores; `slugifyId` does not).

## Decision

Keep them separate. Do not consolidate into a shared `lib/handle.ts` or similar.

## Reasoning

**SceneScript handles** and **Cast Member IDs** are different domain concepts:

- A SceneScript handle is an ephemeral key scoped to one SceneScript. It is generated from the Character's name in the Prose and used as the key in `script.characters` / `script.backgrounds`. The Scene Writer agent emits it verbatim; the renderer looks it up from the script map.
- A Cast Member ID is a stable identifier in the Asset Library. It persists across Production Runs.

Critically, **matching a Character to a Cast Member is done by the Casting Director agent via LLM name comparison** (`lookupCharacterByName` on `displayName`), not by ID or handle equality. The two transforms never need to produce the same string for the same input — they serve different lookup paths.

Unifying them would create a false coupling between SceneScript structure and Asset Library identity, and would make the codebase suggest that handle equality is what drives casting — which it is not.
