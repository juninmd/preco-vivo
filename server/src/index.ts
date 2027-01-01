import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createApp } from "./app";
import { type Config, loadConfig } from "./config";
import { openDb } from "./db/migrate";
import { createSefazFetcher } from "./nfce/fetch";
import { createLlmJudge } from "./suggestions/judge";

function startup() {
  let config: Config;
  try {
    config = loadConfig();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Configuração inválida");
    process.exit(1);
  }
  try {
    mkdirSync(dirname(config.dbPath), { recursive: true });
    return { config, db: openDb(config.dbPath) };
  } catch (error) {
    console.error(
      "DB_PATH: não foi possível abrir ou inicializar o banco.",
      error instanceof Error ? error.message : "",
    );
    process.exit(1);
  }
}

const { config, db } = startup();

const app = createApp({
  db,
  fetchHtml: createSefazFetcher(),
  judge: config.llm ? createLlmJudge(config.llm) : null,
  apiToken: config.apiToken,
  corsOrigins: config.corsOrigins,
  webDist: config.webDist,
});

const server = Bun.serve({
  port: config.port,
  fetch: app.fetch,
  // Bodies are tiny JSON (a URL or a short id list); Bun's default is 128 MB.
  maxRequestBodySize: 64 * 1024,
});
console.log(JSON.stringify({ evt: "listening", port: server.port, llm: config.llm?.model ?? null }));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.stop();
    db.close();
    process.exit(0);
  });
}
