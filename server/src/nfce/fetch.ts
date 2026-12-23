import { UserError } from "../errors";

export type FetchHtml = (url: string) => Promise<string>;

type FetchImpl = (url: string, init?: RequestInit) => Promise<Response>;
type Options = { timeoutMs?: number; maxBytes?: number; fetchImpl?: FetchImpl };

export function createSefazFetcher({
  timeoutMs = 15_000,
  maxBytes = 2_000_000,
  fetchImpl = fetch as FetchImpl,
}: Options = {}): FetchHtml {
  return async (url) => {
    let res: Response;
    try {
      res = await fetchImpl(url, {
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
        headers: { "User-Agent": "Mozilla/5.0 (preco-vivo)", Accept: "text/html" },
      });
    } catch (err) {
      throw new UserError(`SEFAZ-SP não respondeu: ${(err as Error).message}`, 502);
    }
    if (!res.ok) throw new UserError(`SEFAZ-SP respondeu HTTP ${res.status}.`, 502);
    try {
      return await readCapped(res, maxBytes);
    } catch (err) {
      if (err instanceof UserError) throw err;
      throw new UserError(`SEFAZ-SP não respondeu: ${(err as Error).message}`, 502);
    }
  };
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const decoder = new TextDecoder(charsetOf(res.headers.get("content-type")));
  let size = 0;
  let html = "";
  for await (const chunk of res.body) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new UserError("Resposta da SEFAZ grande demais.", 502);
    html += decoder.decode(chunk, { stream: true });
  }
  return html + decoder.decode();
}

/**
 * `charset="ISO-8859-1"` (com aspas) e rótulos como `latin1` ou `cp1252` caíam em
 * UTF-8 e "São" virava "S\uFFFDo". O TextDecoder conhece todos os rótulos WHATWG;
 * rótulo desconhecido continua em UTF-8.
 */
function charsetOf(contentType: string | null): string {
  const label = /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType ?? "")?.[1];
  if (!label) return "utf-8";
  try {
    return new TextDecoder(label).encoding;
  } catch {
    return "utf-8";
  }
}
