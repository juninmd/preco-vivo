import { describe, expect, test } from "bun:test";
import { stampServiceWorker } from "../vite-sw";

const source = await Bun.file(new URL("../public/sw.js", import.meta.url)).text();
const ORIGIN = "https://app.exemplo";
const FILES = ["assets/index-aaa.js", "assets/index-bbb.css", "assets/reader-ccc.wasm"];

type Handler = (event: unknown) => void;

/** Runs sw.js against an in-memory Cache Storage and a fake network. */
function boot(script: string, stores: Map<string, Map<string, Response>>, network: Record<string, () => Response>) {
  const handlers: Record<string, Handler> = {};
  const online = { value: true };
  const path = (r: string | Request) => (typeof r === "string" ? r : new URL(r.url).pathname);
  const fetchFake = async (r: string | Request) => {
    const make = network[path(r)];
    if (!online.value || !make) throw new TypeError("offline");
    return make();
  };
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return {
      put: async (r: string | Request, res: Response) => void store.set(path(r), res),
      addAll: async (urls: string[]) => {
        for (const u of urls) store.set(u, await fetchFake(u));
      },
    };
  };
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (k: string) => stores.delete(k),
    match: async (r: string | Request) => {
      for (const store of stores.values()) {
        const hit = store.get(path(r));
        if (hit) return hit.clone();
      }
    },
  };
  const self = {
    addEventListener: (type: string, fn: Handler) => {
      handlers[type] = fn;
    },
    location: { origin: ORIGIN },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  new Function("self", "caches", "fetch", script)(self, caches, fetchFake);

  const lifecycle = async (type: "install" | "activate") => {
    let work: Promise<unknown> = Promise.resolve();
    handlers[type]?.({ waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
  };
  const request = async (url: string) => {
    let response: Promise<Response> | undefined;
    const pending: Promise<unknown>[] = [];
    handlers.fetch?.({
      request: new Request(ORIGIN + url),
      respondWith: (p: Promise<Response>) => (response = p),
      waitUntil: (p: Promise<unknown>) => pending.push(p),
    });
    if (!response) return null;
    const body = await (await response).text(); // the page reads the body right away
    await Promise.all(pending);
    return body;
  };
  return { lifecycle, request, online };
}

const shell = Object.fromEntries(
  ["/", "/index.html", "/manifest.webmanifest", "/favicon.svg", "/icon-192.png", "/icon-512.png"].map((u) => [
    u,
    () => new Response(u, { headers: { "content-type": "text/html" } }),
  ]),
);
const assets = (files: string[]) => Object.fromEntries(files.map((f) => [`/${f}`, () => new Response(f)]));

describe("service worker", () => {
  test("one visit is enough to have every file of the build offline, QR reader included", async () => {
    const stores = new Map();
    const sw = boot(stampServiceWorker(source, FILES), stores, { ...shell, ...assets(FILES) });
    await sw.lifecycle("install");
    sw.online.value = false;
    for (const f of FILES) expect(await sw.request(`/${f}`)).toBe(f);
  });

  test("a new deploy drops the files of the old one", async () => {
    const stores = new Map([["preco-vivo-v1", new Map()]]);
    const first = boot(stampServiceWorker(source, FILES), stores, { ...shell, ...assets(FILES) });
    await first.lifecycle("install");
    await first.lifecycle("activate");
    const next = ["assets/index-ddd.js", "assets/reader-ccc.wasm"];
    const second = boot(stampServiceWorker(source, next), stores, { ...shell, ...assets(next) });
    await second.lifecycle("install");
    await second.lifecycle("activate");
    expect(stores.size).toBe(1);
    const kept = [...[...stores.values()][0].keys()].filter((k) => k.startsWith("/assets/"));
    expect(kept.sort()).toEqual(["/assets/index-ddd.js", "/assets/reader-ccc.wasm"]);
  });

  test("a file outside the list is kept after the page reads it, but never an HTML error page", async () => {
    const stores = new Map();
    const html = () => new Response("<html>", { headers: { "content-type": "text/html; charset=utf-8" } });
    const sw = boot(source, stores, { "/assets/late.js": () => new Response("late"), "/assets/gone.js": html });
    expect(await sw.request("/assets/late.js")).toBe("late");
    expect(await sw.request("/assets/gone.js")).toBe("<html>");
    sw.online.value = false;
    expect(await sw.request("/assets/late.js")).toBe("late");
    await expect(sw.request("/assets/gone.js")).rejects.toThrow("offline");
  });

  test("API answers never reach the cache", async () => {
    const sw = boot(source, new Map(), {});
    expect(await sw.request("/api/products")).toBeNull();
  });
});
