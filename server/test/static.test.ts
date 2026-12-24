import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { createApp } from "../src/app";
import { openDb } from "../src/db/migrate";
import { TOKEN } from "./helpers";

const SCRIPT = "console.log('preço');\n".repeat(400);
let dist: string;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  dist = mkdtempSync(join(tmpdir(), "preco-vivo-dist-"));
  mkdirSync(join(dist, "assets"));
  await Bun.write(join(dist, "assets/index-abc.js"), SCRIPT);
  await Bun.write(join(dist, "index.html"), "<!doctype html><div id=root></div>");
  await Bun.write(join(dist, "sw.js"), "// sw");
  app = createApp({
    db: openDb(":memory:"),
    fetchHtml: async () => "",
    judge: null,
    apiToken: TOKEN,
    corsOrigins: [],
    webDist: relative(process.cwd(), dist),
  });
});
afterAll(() => rmSync(dist, { recursive: true, force: true }));

const get = (path: string, headers: Record<string, string> = {}) => app.request(path, { headers });

describe("static files", () => {
  test("hashed assets are gzipped and cached for good", async () => {
    const res = await get("/assets/index-abc.js", { "Accept-Encoding": "gzip" });
    expect(res.headers.get("content-encoding")).toBe("gzip");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    const body = new Uint8Array(await res.arrayBuffer());
    expect(body.byteLength).toBeLessThan(SCRIPT.length / 10);
    expect(new TextDecoder().decode(Bun.gunzipSync(body))).toBe(SCRIPT);
  });

  test("a client without gzip still gets the plain file", async () => {
    const res = await get("/assets/index-abc.js");
    expect(res.headers.get("content-encoding")).toBeNull();
    expect(await res.text()).toBe(SCRIPT);
  });

  test("the page and the service worker are always revalidated", async () => {
    for (const path of ["/", "/index.html", "/sw.js", "/qualquer/rota"]) {
      const res = await get(path);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-cache");
    }
  });

  test("an asset from a previous deploy is a 404, not the page", async () => {
    const res = await get("/assets/index-old.js");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBeNull();
    expect(await res.text()).not.toContain("<html");
  });

  test("API answers do not get a cache policy meant for files", async () => {
    const res = await get("/api/products", { Authorization: `Bearer ${TOKEN}` });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBeNull();
  });
});
