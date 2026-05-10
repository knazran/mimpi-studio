import { Mastra } from "@mastra/core/mastra";
import { MastraCompositeStore } from "@mastra/core/storage";
import { LibSQLStore } from "@mastra/libsql";
import { DuckDBStore } from "@mastra/duckdb";
import {
  Observability,
  DefaultExporter,
  ConsoleExporter,
  SensitiveDataFilter,
} from "@mastra/observability";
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
  storage: new MastraCompositeStore({
    id: "composite-storage",
    default: new LibSQLStore({
      id: "mastra-storage",
      url: "file:./mastra.db",
    }),
    domains: {
      observability: new DuckDBStore().observability,
    },
  }),
  observability: new Observability({
    configs: {
      default: {
        serviceName: "mimpi-studio",
        exporters: [
          new DefaultExporter(),
          new ConsoleExporter(),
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
