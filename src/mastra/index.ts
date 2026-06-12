import { Mastra } from "@mastra/core/mastra";
import { LibSQLStore } from "@mastra/libsql";
import {
  Observability,
  DefaultExporter,
  ConsoleExporter,
  SensitiveDataFilter,
} from "@mastra/observability";
import { castingDirectorAgent } from "./agents/casting-director";
import { backgroundPhotographerAgent } from "./agents/background-photographer";
import { sceneWriterAgent } from "./agents/scene-writer";
import { actingDirectorAgent } from "./agents/acting-director";
import { sceneAnalysisAgent } from "./agents/scene-analysis";
import { visualNovelDirectorWorkflow } from "./workflows/visual-novel-director";
import { ConsoleLogger, LogLevel } from "@mastra/core/logger";

const LOG_LEVEL = (process.env.LOG_LEVEL as LogLevel) || "info";

export const mastra = new Mastra({
  agents: {
    castingDirectorAgent,
    backgroundPhotographerAgent,
    sceneWriterAgent,
    actingDirectorAgent,
    sceneAnalysisAgent,
  },
  workflows: {
    visualNovelDirectorWorkflow,
  },
  storage: new LibSQLStore({
    id: "mastra-storage",
    // mastra dev changes cwd to src/mastra/public/, so use absolute path when provided
    url: process.env.MASTRA_DB_PATH ? `file:${process.env.MASTRA_DB_PATH}` : "file:./mastra.db",
  }),
  observability: new Observability({
    configs: {
      default: {
        serviceName: "mimpi-studio",
        exporters: [
          new DefaultExporter({ strategy: 'realtime' }),
          ...(process.env.NODE_ENV !== 'production' ? [new ConsoleExporter()] : []),
        ],
        spanOutputProcessors: [new SensitiveDataFilter()],
        logging: {
          enabled: true,
        },
      },
    },
  }),
  logger: new ConsoleLogger({
    level: LOG_LEVEL,
  }),
});
