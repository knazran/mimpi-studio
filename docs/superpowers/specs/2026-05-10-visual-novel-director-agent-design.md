# Visual Novel Director Agent — Design Spec
_Date: 2026-05-10_

## Context

Mimpi Studio needs a backend pipeline that takes raw prose and produces a fully resolved `SceneScript` ready for the `VisualNovelEngineRenderer`. The pipeline must handle missing assets gracefully (HITL), support re-triggering individual stages after the first run, and map naturally to the pixel-art "room" UI concept (Writers Room, Actors Room, Photo Room).

---

## Architecture

Three concerns are kept deliberately separate:

- **Registry** (`data/registry.json`) — canonical asset catalog typed as `Registry`. All agents read from it; HITL resolutions write to it.
- **SceneScript** (`data/scenes/{sceneId}.json`) — output of a pipeline run. The `UnresolvedRequest[]` array is the built-in gap signal.
- **Agents** — stateless specialist units. Always read inputs from Registry/LibSQL, never from workflow memory. This makes each one independently re-triggerable.

### ID Conventions (enables parallel execution)

- Character IDs: normalized display name (`vivian`, `marcus`)
- Portrait IDs: `{characterId}_{emotion}` (`vivian_happy`, `marcus_base`)
- Background IDs: `{setting}_{time_of_day}` (`cafe_night`, `bedroom_day`)

These conventions allow `SceneWriterAgent` to write valid IDs without querying the Registry mid-run, while `CastingDirectorAgent` and `BackgroundPhotographerAgent` resolve in parallel.

---

## Workflow (Initial Run)

```
VisualNovelDirectorWorkflow
│
├── Step 1: analyzeScene                    [serial]
│     LLM extracts: { characters[], setting, mood, summary }
│
├── Step 2: parallel
│     ├── CastingDirectorAgent              checks/creates characters in Registry
│     ├── BackgroundPhotographerAgent       checks/creates background in Registry
│     └── SceneWriterAgent                 writes SceneScript from Registry snapshot
│
├── Step 3: ActingDirectorAgent             [serial — reconciles after parallel]
│     resolves portrait UnresolvedRequests against updated Registry
│
├── Step 4: SceneCheck                      [serial — pure validation]
│     validates all beat IDs exist in Registry, all unresolved have fallbacks
│
└── Step 5: VisualNovelEngineRenderer       [out of scope for this spec]
```

After the initial run, each agent is also registered as a standalone Mastra Agent callable via direct API:

```
POST /api/agents/casting-director
POST /api/agents/background-photographer
POST /api/agents/scene-writer
POST /api/agents/acting-director
```

---

## UI Contract (non-negotiable — UI already built to these)

The frontend (`src/components/writers-room.tsx`) hardcodes these values. Backend must match exactly.

**Agent IDs & room assignments:**
| Agent ID | Room | Visible station |
|---|---|---|
| `scene-writer` | `writers-room` | Yes |
| `casting` | `actors-room` | Yes |
| `acting-dir` | `actors-room` | Yes |
| `bg-photo` | `photo-room` | Yes |
| `renderer` | `writers-room` | Yes |

The `VisualNovelDirectorWorkflow` orchestrator is not a visible station — it's the invisible conductor.

**PendingAction kinds (must use exactly these):**
- `cast-selection` — CastingDirectorAgent triggers this for missing characters
- `background-selection` — BackgroundPhotographerAgent triggers this for missing backgrounds
- `variant-generation` — ActingDirectorAgent triggers this for missing portrait variants

**PendingAction metadata fields required by UI:**
```typescript
// cast-selection / background-selection
{ kind, id, title, description, evidence, primaryActionLabel, secondaryActionLabel? }

// variant-generation (additional fields)
{ kind, id, title, description, evidence, primaryActionLabel, secondaryActionLabel?,
  characterName, requiredEmotion, castId }
```

**WritersRoomEvent types the UI listens for:**
- `scene_spec_produced` → SceneWriterAgent done
- `variant_missing` → ActingDirectorAgent found a gap
- `scene_check_passes` → SceneCheck step passed
- `render_complete` → VisualNovelEngineRenderer done
- `user_action_resolved` → user resolved a pending action

---

## Agent Definitions

### analyzeScene (workflow step, not a standalone agent)
- **Input**: prose string
- **Output**: `{ characters: string[], setting: string, mood: string, summary: string }`
- **How**: LLM tool call, no HITL

### CastingDirectorAgent (`casting`, `actors-room`)
- **Input**: `{ characters: string[] }` (from analyzeScene)
- **Tools**:
  - `lookupCharacter(name: string) → CharacterAsset | null`
  - `createCharacter(id: string, displayName: string, description: string) → CharacterAsset`
  - `generateBasePortrait(characterId: string, description: string) → PortraitAsset` — calls OpenAI Images API, writes file to `public/assets/cast/{characterId}/`, updates Registry. This is what the user called `generateNewCastMember` in the original spec.
- **Flow**: for each character name → lookup → if missing, HITL → user picks "Select existing" | "Generate new" | "Skip"
- **HITL payload**: `{ kind: 'cast-selection', characterName, title, description, evidence, primaryActionLabel: 'Generate portrait', secondaryActionLabel: 'Select existing' }`
- **Output**: writes new CharacterAsset(s) to Registry

### BackgroundPhotographerAgent (`bg-photo`, `photo-room`)
- **Input**: `{ setting: string, mood: string }` (from analyzeScene)
- **Tools**:
  - `lookupBackground(tags: string[], description: string) → BackgroundAsset | null`
  - `generateBackground(description: string, tags: string[]) → BackgroundAsset` — calls OpenAI Images API, writes to `public/assets/backgrounds/`, updates Registry
- **Flow**: lookup backgrounds matching setting tags → if none, HITL → user picks "Select existing" | "Generate new" | "Skip"
- **HITL payload**: `{ kind: 'background-selection', title, description, evidence, primaryActionLabel: 'Generate background', secondaryActionLabel: 'Select existing' }`
- **Output**: writes new BackgroundAsset to Registry (if generated)

### SceneWriterAgent (`scene-writer`, `writers-room`)
- **Input**: `{ prose: string, characters: string[], setting: string, mood: string, registry: Registry }`
- **Tools**:
  - `getRegistry() → Registry`
  - (outputs SceneScript directly via LLM structured output)
- **Flow**: LLM writes full `SceneScript` with beats. For any portrait reference not in Registry, adds `UnresolvedRequest`. No HITL.
- **Output**: `SceneScript` with beats + `UnresolvedRequest[]`
- **Emits event**: `scene_spec_produced`

### ActingDirectorAgent (`acting-dir`, `actors-room`)
- **Input**: `{ sceneScript: SceneScript, registry: Registry }` (Registry now updated post-parallel HITL)
- **Tools**:
  - `lookupPortrait(characterId: string, portraitId: string) → PortraitAsset | null`
  - `generatePortraitVariant(characterId: string, emotion: string, description: string) → PortraitAsset` — calls OpenAI Images API (img2img with base portrait as reference), writes to `public/assets/cast/{characterId}/variants/`, updates Registry
- **Flow**: for each `UnresolvedRequest` of type `portrait` → re-check against updated Registry → if still missing, HITL → user picks "Generate variant" | "Use fallback"
- **HITL payload**: `{ kind: 'variant-generation', characterName, requiredEmotion, castId, title, description, evidence, primaryActionLabel: 'Generate variant', secondaryActionLabel: 'Use fallback' }`
- **Emits event**: `variant_missing` (per gap found)
- **Output**: updated Registry (new portrait variants) + updated SceneScript (resolved beat IDs or confirmed fallbacks)

### SceneCheck (workflow step, not a standalone agent)
- **Input**: `{ sceneScript: SceneScript, registry: Registry }`
- **Validates**:
  - All `SceneBeat.bg` IDs exist in `registry.backgrounds`
  - All `EnterBeat.char` and `EnterBeat.portrait` IDs exist in registry
  - All `PortraitBeat.portrait` IDs exist
  - All `UnresolvedRequest` items have a `fallback` that exists in Registry
- **Output**: `{ pass: boolean, issues: string[] }`
- **Emits event**: `scene_check_passes` (on pass)

---

## HITL Pattern

Two contexts, same `PendingAction` shape:

**Workflow context (initial run)**:
```typescript
// Inside a workflow step
const resolution = await context.suspend({
  type: 'missing_character',
  characterName: 'Marcus',
  options: ['select_existing', 'generate_new', 'skip']
});
// Resumes when user resolves via UI
```

**Standalone context (re-trigger)**:
1. Agent detects missing asset → returns `{ status: 'needs_input', pendingAction: PendingAction }`
2. API route writes `PendingAction` to LibSQL
3. UI station shows pending action badge
4. User clicks resolve → `POST /api/agents/{agentId}/resolve` with resolution
5. Agent re-invoked with `{ ...originalInput, resolution }`

Both surfaces use the existing `PendingAction` type from `src/lib/writers-room.ts`.

---

## Data Layer

| Store | What lives here |
|---|---|
| `data/registry.json` | Canonical asset catalog (Registry type) |
| `data/scenes/{sceneId}.json` | SceneScript per scene |
| LibSQL | Workflow run state, PendingAction records, agent run history |

---

## File Structure

```
src/
  lib/
    types/
      scene-script.ts           # Registry + SceneScript types (already defined by user)
    registry.ts                 # readRegistry(), writeRegistry(), lookupCharacter(), etc.
  mastra/
    agents/
      casting-director.ts
      background-photographer.ts
      scene-writer.ts
      acting-director.ts
    tools/
      scene-analysis.ts         # extractSceneElements tool
      registry-tools.ts         # lookup/create tools shared across agents
      asset-generation.ts       # generateBasePortrait, generateBackground, generatePortraitVariant
    workflows/
      visual-novel-director.ts  # main workflow definition
    index.ts                    # updated to register all agents + workflow
  app/
    api/
      agents/
        [agentId]/
          route.ts              # standalone agent trigger
          resolve/
            route.ts            # HITL resolution endpoint
data/
  registry.json                 # initial empty registry
```

---

## Verification

1. **Unit**: each tool function tested with a fixture `registry.json` — lookupCharacter returns null for missing, creates correctly, generateBasePortrait writes to Registry and filesystem
2. **Workflow smoke test**: submit a short prose snippet → workflow runs → SceneScript produced → SceneCheck passes
3. **HITL test**: submit prose with an unknown character → CastingDirectorAgent suspends → simulate resolution → workflow resumes → character in Registry
4. **Standalone re-trigger**: after initial run, POST to `/api/agents/acting-director` with existing sceneId → agent re-reads SceneScript + Registry → returns updated result
5. **SceneCheck failure**: manually introduce an invalid portrait ID in a SceneScript → SceneCheck returns `{ pass: false, issues: [...] }`
