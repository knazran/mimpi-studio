import { Mastra } from "@mastra/core/mastra";
import { LibSQLStore } from "@mastra/libsql";
import { writersRoomAgent } from "./agents";
import { castingDirectorAgent } from "./agents/casting-director";
import { backgroundPhotographerAgent } from "./agents/background-photographer";
import { sceneWriterAgent } from "./agents/scene-writer";
import { actingDirectorAgent } from "./agents/acting-director";
import { visualNovelDirectorWorkflow } from "./workflows/visual-novel-director";
import { ConsoleLogger, LogLevel } from "@mastra/core/logger";

const LOG_LEVEL = (process.env.LOG_LEVEL as LogLevel) || "info";

export const mastra = new Mastra({
  agents: {
    writersRoomAgent,
    castingDirectorAgent,
    backgroundPhotographerAgent,
    sceneWriterAgent,
    actingDirectorAgent,
  },
  workflows: {
    visualNovelDirectorWorkflow,
  },
  storage: new LibSQLStore({
    id: "mastra-storage",
    url: ":memory:",
  }),
  logger: new ConsoleLogger({
    level: LOG_LEVEL,
  }),
});
