import type { ProductStats } from "./repo";

export const MAX_EXPORT_ROWS = 5000;

const COLUMNS = [
  "id",
  "produto",
  "unidade",
  "compras",
  "preco_primeiro",
  "preco_ultimo",
  "preco_minimo",
  "preco_maximo",
  "variacao_percentual",
  "ultima_compra",
];

// Spreadsheet apps run cells starting with these characters as formulas.
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === "string" && FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const price = (cents: number) => (cents / 100).toFixed(2);
const change = (first: number, last: number) => (first > 0 ? ((last - first) * 100) / first : 0).toFixed(2);

/** UTF-8 BOM + CRLF so Excel and Sheets open accented product names correctly. */
export function productsCsv(rows: ProductStats[]): string {
  const lines = rows.map((p) =>
    [
      p.id,
      csvCell(p.name),
      csvCell(p.unit),
      p.purchases,
      price(p.firstCents),
      price(p.lastCents),
      price(p.minCents),
      price(p.maxCents),
      change(p.firstCents, p.lastCents),
      csvCell(p.lastSeen),
    ].join(","),
  );
  return `\uFEFF${COLUMNS.join(",")}\r\n${lines.join("\r\n")}${lines.length ? "\r\n" : ""}`;
}
