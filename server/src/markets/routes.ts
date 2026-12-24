import type { Database } from "bun:sqlite";
import { Hono } from "hono";
import { createMarketRepo } from "./repo";

export function marketRoutes(db: Database) {
  const repo = createMarketRepo(db);
  return new Hono().get("/compare", (c) => c.json(repo.compare()));
}
