import { describe, expect, test } from "bun:test";
import { loadConfig } from "../src/config";

const base = { API_TOKEN: "x".repeat(24) };

describe("loadConfig", () => {
  test("defaults the port to 3000, also when PORT is empty", () => {
    expect(loadConfig(base).port).toBe(3000);
    expect(loadConfig({ ...base, PORT: "" }).port).toBe(3000);
  });
  test("rejects a PORT that is not a valid TCP port", () => {
    for (const PORT of ["abc", "0", "-1", "70000", "80.5"]) {
      expect(() => loadConfig({ ...base, PORT })).toThrow("PORT");
    }
  });
  test("requires a long API_TOKEN", () => {
    expect(() => loadConfig({ API_TOKEN: "short" })).toThrow("API_TOKEN");
  });
});

describe("startup diagnostics", () => {
  test("reports all invalid settings without echoing their values", () => {
    const invalid = () =>
      loadConfig({
        API_TOKEN: "troque-por-um-segredo-com-24-caracteres-ou-mais",
        PORT: "abc",
        DB_PATH: " ",
        CORS_ORIGINS: "https://valid.test,*",
        LLM_BASE_URL: "http://model.test/v1",
        LLM_MODEL: " ",
      });
    expect(invalid).toThrow(/API_TOKEN.*PORT.*DB_PATH.*CORS_ORIGINS.*LLM_BASE_URL.*LLM_API_KEY.*LLM_MODEL/s);
    expect(invalid).not.toThrow(/troque-por|model\.test/);
  });

  test("requires exact browser origins and keeps the Capacitor default", () => {
    expect(loadConfig(base).corsOrigins).toContain("capacitor://localhost");
    for (const CORS_ORIGINS of ["*", "https://x.test/", "https://a.test,https://b.test/path", "null", "oops"]) {
      expect(() => loadConfig({ ...base, CORS_ORIGINS })).toThrow("CORS_ORIGINS");
    }
    expect(loadConfig({ ...base, CORS_ORIGINS: "" }).corsOrigins).toEqual([]);
    expect(loadConfig({ ...base, CORS_ORIGINS: " https://x.test, capacitor://localhost" }).corsOrigins).toEqual([
      "https://x.test",
      "capacitor://localhost",
    ]);
  });

  test("keeps suggestions optional but rejects incomplete gateway settings", () => {
    expect(loadConfig({ ...base, LLM_BASE_URL: "", LLM_API_KEY: "" }).llm).toBeNull();
    expect(() => loadConfig({ ...base, LLM_API_KEY: "example" })).toThrow("LLM_BASE_URL");
    expect(() => loadConfig({ ...base, LLM_BASE_URL: "https://x.test/v1" })).toThrow("LLM_API_KEY");
    for (const LLM_BASE_URL of ["not-a-url", "http://x.test", "https://x.test/v1?x=y", "https://x.test/#tag"]) {
      expect(() => loadConfig({ ...base, LLM_BASE_URL, LLM_API_KEY: "example" })).toThrow("LLM_BASE_URL");
    }
  });

  test("accepts HTTPS paths and local development servers with a model", () => {
    for (const LLM_BASE_URL of ["https://x.test/v1", "http://localhost:4000/v1", "http://127.0.0.1:8080"]) {
      const env = { ...base, LLM_BASE_URL, LLM_API_KEY: "example" };
      expect(loadConfig(env).llm?.model).toBe("cloud/llama-8b");
      expect(loadConfig({ ...env, LLM_MODEL: "custom" }).llm).toEqual({
        baseUrl: LLM_BASE_URL,
        apiKey: "example",
        model: "custom",
      });
      expect(() => loadConfig({ ...env, LLM_MODEL: "" })).toThrow("LLM_MODEL");
    }
  });
});
