import { describe, expect, test } from "bun:test";
import { buildNfceHtml, type FixtureItem, makeKey, qrUrl } from "./fixtures/nfce-sp";
import { setup } from "./helpers";

const item = (name: string, code: string, unit: string, price: string): FixtureItem => ({
  name,
  code,
  qty: "1",
  unit,
  unitPrice: price,
  total: price,
});

type PriceRow = [string, string, string, string];

const receipt = (key: string, issued: string, rows: PriceRow[]) => {
  const items = rows.map(([name, code, unit, price]) => item(name, code, unit, price));
  const cents = rows.reduce((sum, row) => sum + Math.round(Number(row[3].replace(",", ".")) * 100), 0);
  const total = (cents / 100).toFixed(2).replace(".", ",");
  return buildNfceHtml({ key, issued, items, total, discount: "0,00", paid: total });
};

const R1 = makeKey({ number: "000000951", yymm: "2609" });
const R2 = makeKey({ number: "000000952", yymm: "2610" });
const R3 = makeKey({ number: "000000953", yymm: "2611" });

function priceHistory() {
  const pages = new Map([
    [
      R1,
      receipt(R1, "10/09/2026 10:00:00-03:00", [
        ["CAFE PILAO TRAD 500G", "1001", "UN", "24,90"],
        ["LEITE ITALAC INT 1L", "1002", "UN", "4,99"],
        ["FEIJAO CAMIL 1KG", "1003", "UN", "9,49"],
        ["BANANA NANICA KG", "1004", "KG", "5,99"],
      ]),
    ],
    [
      R2,
      receipt(R2, "12/10/2026 10:00:00-03:00", [
        ["CAFE PILAO TRAD 500G", "1001", "UN", "21,90"],
        ["LEITE ITALAC INT 1L", "1002", "UN", "5,49"],
        ["FEIJAO CAMIL 1KG", "1003", "UN", "8,49"],
      ]),
    ],
    [
      R3,
      receipt(R3, "14/11/2026 10:00:00-03:00", [
        ["CAFE PILAO TRAD 500G", "1001", "UN", "18,90"],
        ["LEITE ITALAC INT 1L", "1002", "UN", "5,49"],
        ["FEIJAO CAMIL 1KG", "1003", "UN", "6,99"],
      ]),
    ],
  ]);
  return setup({ pages });
}

describe("price opportunities sort", () => {
  test("ranks products by the discount from their highest recorded price", async () => {
    const { call } = priceHistory();
    for (const key of [R1, R2, R3]) {
      expect((await call("POST", "/api/receipts", { url: qrUrl(key) })).status).toBe(201);
    }

    const { status, body } = await call("GET", "/api/products?sort=deals");
    expect(status).toBe(200);
    const items = body.items as {
      name: string;
      purchases: number;
      maxCents: number;
      lastCents: number;
      minCents: number;
    }[];
    expect(items.map((p) => p.name)).toEqual([
      "FEIJAO CAMIL 1KG",
      "CAFE PILAO TRAD 500G",
      "BANANA NANICA KG",
      "LEITE ITALAC INT 1L",
    ]);
    const [feijao, cafe, banana, leite] = items;
    if (!feijao || !cafe || !banana || !leite) throw new Error("expected 4 products");

    const offMax = (p: { maxCents: number; lastCents: number }) => (p.maxCents - p.lastCents) / p.maxCents;
    expect(offMax(feijao)).toBeGreaterThan(offMax(cafe));
    expect(offMax(cafe)).toBeGreaterThan(0);
    // A single purchase (max === last) and a product back at its maximum are not opportunities.
    expect(offMax(banana)).toBe(0);
    expect(offMax(leite)).toBe(0);
    // The two products at their historical low are highlighted by the UI badge rule.
    expect(feijao.lastCents <= feijao.minCents).toBe(true);
    expect(cafe.lastCents <= cafe.minCents).toBe(true);
    expect(leite.lastCents).toBeGreaterThan(leite.minCents);
  });

  test("combines with search and rejects unknown sorts", async () => {
    const { call } = priceHistory();
    for (const key of [R1, R2, R3]) {
      await call("POST", "/api/receipts", { url: qrUrl(key) });
    }
    const filtered = await call("GET", `/api/products?sort=deals&q=${encodeURIComponent("café")}`);
    expect(filtered.body.items.map((p: { name: string }) => p.name)).toEqual(["CAFE PILAO TRAD 500G"]);
    expect((await call("GET", "/api/products?sort=drop")).status).toBe(400);
  });
});
