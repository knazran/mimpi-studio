# Mimpi Studio

A human-in-the-loop AI writers room for visual novel production. You feed it prose. A team of specialised agents — Casting Director, Background Photographer, Scene Writer, Acting Director — breaks it down into a validated scene script, flagging decisions that need a human to resolve.

Agents appear as pixel-art sprites in a top-down room. When an agent needs your input (a missing character, an unresolved background, an emotion variant that doesn't exist yet), it stops and waits. You pick from the asset library or commission a new generation. The pipeline continues once you sign off.

## How it works

```
Prose input
    │
    ▼
Director — analyse scene, extract characters + setting + mood
    │
    ├─ Casting Director  — look up characters in registry; flag unknowns
    ├─ Background Photographer — match background by tags; flag missing
    └─ Scene Writer       — generate SceneScript JSON (beats + dialogue)
    │
    ▼
Acting Director — inspect unresolved portrait variants, flag missing emotions
    │
    ▼
Scene Check — validate every registry reference; save scene to disk
```

Human review happens at each flag. The UI surfaces a picker: browse the existing asset library or describe something new for DALL-E to generate.

## Prerequisites

- Node.js 18+
- An OpenAI API key (GPT-4o for writing, DALL-E 3 for asset generation)

## Getting started

```bash
# 1. Add your OpenAI key
echo "OPENAI_API_KEY=your-key-here" >> .env

# 2. Install dependencies
npm install

# 3. Start both servers
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Paste prose into the input and watch the room come alive.

`npm run dev` runs the Next.js UI and the Mastra agent server concurrently. Use `npm run dev:debug` if you need verbose agent logs.

## Asset system

Assets live in two places:

| Type | Location | Format |
|---|---|---|
| Registry (source of truth) | `data/registry.json` | JSON — characters, backgrounds, sfx, music |
| Image files | `public/assets/` | PNG with transparent background |

Character portraits go in `public/assets/cast/{characterId}/` with emotion variants under `variants/`. Backgrounds go in `public/assets/backgrounds/`.

To register a pre-generated asset, add the file and add an entry to `data/registry.json`. Tags follow Danbooru conventions and are used by the casting and background agents to match assets to scene requirements.

## Project structure

```
src/
  app/
    api/
      workflow/visual-novel-director/  — POST to start a pipeline run
      scenes/[sceneId]/stream/         — SSE stream of agent events
      agents/[agentId]/resolve/        — POST to resolve a pending decision
  components/
    writers-room.tsx                   — room canvas, sprites, inspector, live feed
    asset-picker-modal.tsx             — browse library or commission new generation
  lib/
    registry.ts                        — read/write/lookup helpers for registry.json
    scene-events.ts                    — append and stream JSONL event files
    writers-room.ts                    — pure reducer: events → agent UI state
    types/scene-script.ts              — SceneScript, Beat, and registry types
  mastra/
    agents/                            — Casting Director, BG Photographer, Scene Writer, Acting Director
    tools/
      asset-generation.ts              — DALL-E 3 generation + auto-registration
      registry-tools.ts                — Mastra tool wrappers for registry lookups
    workflows/
      visual-novel-director.ts         — the 5-step orchestration pipeline

data/
  registry.json                        — master asset registry
  scenes/                              — generated scene scripts + event streams

public/
  assets/
    cast/                              — character portraits and variants
    backgrounds/                       — background images
```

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
