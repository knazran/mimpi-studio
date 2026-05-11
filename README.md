# Mimpi Studio

<img width="1536" height="1024" alt="Mimpi Studio banner" src="https://github.com/user-attachments/assets/b5d3cf2e-7e49-40c1-8463-e6db23fcd150" />

**Prose in. Playable visual novel out.**

Mimpi Studio is your AI production house. Drop in a paragraph of story and a crew of specialist agents — Casting Director, Background Photographer, Scene Writer, Acting Director — gets to work. They cast your characters, scout the backgrounds, write every beat, direct the performances, and hand you a fully validated `SceneScript` ready to play.

You stay in the director's chair. The pipeline pauses anytime it needs you — pick from your asset library or commission a brand-new portrait or background on the spot. No missing assets. No broken references. Just stories to indulge in your daydream with the characters you like.

## Features

- **Prose-to-scene pipeline** — paste a paragraph, get a fully validated `SceneScript` with beats, dialogue, and stage directions.
- **Cast your own characters** — generate base portraits with gpt-image-2, auto-registered with transparent backgrounds and ready for reuse across every scene.
- **Sprite variations on demand** — need a *surprised* Maya or a *crying* Aiden? Spawn new emotion variants from the base portrait without re-rolling the whole character.
- **Backgrounds, scouted or generated** — the Background Photographer searches your registry first; if nothing fits, commission a new one with a single prompt.
- **Reusable asset library** — characters, emotions, and backgrounds live in a tagged registry, so the more you build, the less the agents need to generate.
- **Human-in-the-loop, not human-on-the-hook** — the workflow suspends only when a real decision is needed (missing cast, missing background, missing emotion). Everything else is automated.
- **Live writers room** — watch each agent's progress in real time via SSE, with sprite-based status, inspector, and event feed.
- **Built-in scene player** — hit play and your `SceneScript` runs as an actual visual novel: backgrounds, character layers, dialogue boxes, transitions.
- **Resumable runs** — workflow state is persisted, so a paused production picks up exactly where it left off, even across restarts.

## How it works

```
Prose input
    │
    ▼
analyzeScene — extract characters + setting + mood + summary
    │
    ├── castingStep ─────────┐   (parallel; each suspends if assets missing)
    └── backgroundStep ──────┤
    │
    ▼
sceneWriterStep — produce SceneScript JSON (beats + dialogue)
    │
    ▼
actingDirectorStep — flag missing portrait variants (suspends per variant)
    │
    ▼
sceneCheckStep — validate every registry reference; persist SceneScript
```

Each suspend produces a pending decision that the UI surfaces in the writers room. The `asset-picker-modal` lets you browse the existing asset library or describe something new for gpt-image-2 to generate. Resolving the decision resumes the workflow from where it left off.

## Prerequisites

- Node.js 18+
- An OpenAI API key (GPT-4o for agents, gpt-image-2 for asset generation)

## Getting started

```bash
# 1. Add your OpenAI key
echo "OPENAI_API_KEY=your-key-here" >> .env

# 2. Install dependencies
npm install

# 3. Start both servers
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Paste prose into the input and watch the room come alive, or open the **Scenes** tab to replay an existing SceneScript.

`npm run dev` runs the Next.js UI and the Mastra agent server concurrently. Use `npm run dev:debug` if you need verbose agent logs.

## Asset system

Assets live in two places:

| Type | Location | Format |
|---|---|---|
| Registry (source of truth) | [public/data/registry.json](public/data/registry.json) | JSON — characters, backgrounds, sfx, music, deliveries |
| Image files | [public/assets/](public/assets/) | PNG with transparent background |

Character portraits go in `public/assets/cast/{characterId}/` with emotion variants under `variants/`. Backgrounds go in `public/assets/backgrounds/`. Generated SceneScripts and their event streams live in `public/data/scenes/`.

To register a pre-generated asset, drop the file in the right folder and add an entry to `public/data/registry.json`. Tags follow Danbooru conventions and are used by the casting and background agents to match assets to scene requirements.

## Project structure

```
src/
  app/
    page.tsx                           — landing: prose input + scenes list
    writers-room/page.tsx              — live writers room view for a scene run
    play/                              — SceneScript player (engine + layers)
      SceneEngine.tsx                  — beat-by-beat playback state machine
      BackgroundLayer.tsx              — background renderer
      CharacterLayer.tsx               — portrait + emotion renderer
      EffectLayer.tsx                  — SFX / transition layer
      TextBox.tsx                      — dialogue + narration UI
    api/
      workflow/visual-novel-director/  — POST to start a pipeline run
      scenes/                          — GET scene list
      scenes/[sceneId]/data/           — GET scene script + meta
      scenes/[sceneId]/stream/         — SSE stream of agent events
      agents/[agentId]/resolve/        — POST to resolve a pending suspend
      cast/                            — GET registered characters
      backgrounds/                     — GET registered backgrounds
  components/
    writers-room.tsx                   — room canvas, sprites, inspector, live feed
    asset-picker-modal.tsx             — browse library or commission new generation
    cast-list-view.tsx                 — character asset browser
    background-list-view.tsx           — background asset browser
    room-tab-bar.tsx                   — tab switcher between room / cast / backgrounds
  lib/
    registry.ts                        — read/write/lookup helpers for registry.json
    scene-events.ts                    — append + read JSONL event files
    scene-validation.ts                — validate SceneScript refs; rerun on edit
    agent-streaming.ts                 — stream Mastra agent output with logging
    workflow-run-registry.ts           — in-memory map of active workflow runs (for resume)
    image-generation.ts                — gpt-image-2 client + background removal
    writers-room.ts                    — pure reducer: events → agent UI state
    types/scene-script.ts              — SceneScript, Beat, registry types
  mastra/
    index.ts                           — Mastra instance: agents, workflow, LibSQL, observability
    agents/
      casting-director.ts              — registry character lookups
      background-photographer.ts       — registry background lookups
      scene-writer.ts                  — SceneScript JSON producer
      acting-director.ts               — portrait variant gap analysis
    tools/
      scene-analysis.ts                — LLM-backed prose → characters/setting/mood/summary
      registry-tools.ts                — Mastra tool wrappers around registry helpers
      generate-base-portrait.ts        — gpt-image-2 base portrait + auto-registration
      generate-portrait-variant.ts     — gpt-image-2 emotion variant generation
      generate-background.ts           — gpt-image-2 background generation
    workflows/
      visual-novel-director.ts         — analyzeScene → parallel(casting,bg) → sceneWriter → acting → sceneCheck

public/
  data/
    registry.json                      — master asset registry
    scenes/                            — generated SceneScripts + JSONL event streams + prose sidecars
  assets/
    cast/                              — character portraits and emotion variants
    backgrounds/                       — background images

mastra.db                              — LibSQL store for workflow run state (suspend/resume)
```

## Workflow steps in detail

| Step | Role | Suspends on |
|---|---|---|
| `analyzeScene` | Extract characters, setting, mood, summary from prose; write `{sceneId}.meta.json` sidecar | — |
| `castingStep` | Look up each named character in the registry | Any character missing → `missingCharacters` |
| `backgroundStep` | Run BG Photographer agent against registry tags | Agent reports "no matching background" → `missingSetting` |
| `sceneWriterStep` | Produce SceneScript JSON given confirmed assets + prose | — |
| `actingDirectorStep` | Find unresolved portrait variants in the SceneScript | First missing variant → `{ characterId, emotion, castId }` |
| `sceneCheckStep` | Parse SceneScript JSON, persist to `public/data/scenes/{sceneId}.json`, validate every registry reference | — |

Suspends are resumed via `POST /api/agents/[agentId]/resolve` with the user's chosen asset (existing pick or freshly generated).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | UI + agent server, concurrent |
| `npm run dev:ui` | Next.js only |
| `npm run dev:agent` | Mastra agent server only |
| `npm run dev:debug` | Both servers with `LOG_LEVEL=debug` |
| `npm run build` | Production build |
| `npm start` | Production server |

## License

MIT
