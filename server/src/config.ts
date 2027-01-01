export type Config = {
  port: number;
  dbPath: string;
  apiToken: string;
  corsOrigins: string[];
  webDist: string | null;
  llm: { baseUrl: string; apiKey: string; model: string } | null;
};

function validOrigin(value: string): boolean {
  // Capacitor uses a custom scheme, so URL.origin alone would reject our default.
  if (value === "capacitor://localhost") return true;
  const url = URL.parse(value);
  return !!url && (url.protocol === "https:" || url.protocol === "http:") && url.origin === value;
}

function validGateway(value: string): boolean {
  const url = URL.parse(value);
  if (!url || url.username || url.password || /[?#]/.test(value)) return false;
  return (
    url.protocol === "https:" ||
    (url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1"))
  );
}

export function loadConfig(env: Record<string, string | undefined> = Bun.env): Config {
  const errors: string[] = [];
  const apiToken = env.API_TOKEN ?? "";
  if (apiToken.trim().length < 24 || apiToken.trim() === "troque-por-um-segredo-com-24-caracteres-ou-mais")
    errors.push("API_TOKEN: use um segredo próprio com pelo menos 24 caracteres");

  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push("PORT: use um número inteiro de 1 a 65535");
  const dbPath = env.DB_PATH ?? "data/preco-vivo.db";
  if (!dbPath.trim()) errors.push("DB_PATH: informe o caminho do arquivo SQLite");

  const corsOrigins = (env.CORS_ORIGINS ?? "http://localhost:5173,https://localhost,capacitor://localhost")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!corsOrigins.every(validOrigin)) errors.push("CORS_ORIGINS: use origens exatas, sem *, caminho ou barra final");

  const { LLM_BASE_URL, LLM_API_KEY } = env;
  const baseUrl = LLM_BASE_URL?.trim();
  const apiKey = LLM_API_KEY?.trim();
  const model = (env.LLM_MODEL ?? "cloud/llama-8b").trim();
  if (baseUrl || apiKey) {
    if (!baseUrl || !validGateway(baseUrl))
      errors.push("LLM_BASE_URL: use HTTPS sem credenciais, consulta ou fragmento (HTTP só em localhost ou 127.0.0.1)");
    if (!apiKey) errors.push("LLM_API_KEY: informe a chave do gateway");
    if (!model) errors.push("LLM_MODEL: informe o modelo ou remova a variável para usar o padrão");
  }

  if (errors.length) throw new Error(`Configuração inválida:\n- ${errors.join("\n- ")}`);
  return {
    port,
    dbPath,
    apiToken,
    corsOrigins,
    webDist: env.WEB_DIST || null,
    llm: baseUrl && apiKey ? { baseUrl, apiKey, model } : null,
  };
}
