# Mimpi Studio

Mimpi Studio is a Next.js, CopilotKit, and Mastra prototype for a human-in-the-loop writers room. Agents appear as pixel-art sprites in a top-down room, expose their current workflow state, and open an inspector when the user needs to review or resolve a decision.

## Prerequisites

- Node.js 18+

## Getting Started

1. Add your OpenAI API key

```bash
echo "OPENAI_API_KEY=your-key-here" >> .env
```

2. Install dependencies:

```bash
npm install
```

3. Start the development server:

```bash
npm run dev
```

This will start both the UI and agent servers concurrently.

## Available Scripts

The following scripts can also be run using your preferred package manager:

- `dev` - Starts both UI and agent servers in development mode
- `dev:ui` - Starts only the Next.js UI server
- `dev:agent` - Starts only the Mastra agent server
- `dev:debug` - Starts development servers with debug logging enabled
- `build` - Builds the application for production
- `start` - Starts the production server

## Project Shape

- `src/components/writers-room.tsx` - the room canvas, live feed, inspector, and pixel sprites
- `src/lib/writers-room.ts` - deterministic workflow-event to agent-state mapping
- `src/lib/writers-room.test.ts` - reducer coverage for attention and resolution behavior
- `src/mastra/agents/index.ts` - the CopilotKit/Mastra assistant backing the sidebar

## License

This project is licensed under the MIT License. See `LICENSE` for details.
