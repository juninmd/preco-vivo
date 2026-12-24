import { describe, expect, test } from "bun:test";
import { BANANA, buildNfceHtml, CAFE, type FixtureItem, LEITE, makeKey, qrUrl } from "./fixtures/nfce-sp";
import { setup } from "./helpers";

const A_OLD = makeKey({ number: "000000601", cnpj: "11111111000111" });
const A_NEW = makeKey({ number: "000000602", cnpj: "11111111000111" });
const B_KEY = makeKey({ number: "000000603", cnpj: "22222222000122" });

function receipt(key: string, storeName: string, cnpj: string, issued: string, items: FixtureItem[], total: string) {
  return buildNfceHtml({
    key,
    storeName,
    cnpj,
    issued,
    items,
    total,
    discount: "0,00",
    paid: total,
  });
}

function twoMarkets() {
  const pages = new Map([
    [
      A_OLD,
      receipt(
        A_OLD,
        "MERCADO BARATO",
        "11111111000111",
        "01/09/2026 10:00:00",
        [
          { ...CAFE, unitPrice: "15,00", total: "30,00" },
          { ...LEITE, qty: "1", total: "4,79", unitPrice: "4,79" },
          { ...BANANA },
        ],
        "42,19",
      ),
    ],
    [
      A_NEW,
      receipt(
        A_NEW,
        "MERCADO BARATO",
        "11111111000111",
        "18/09/2026 10:00:00",
        [
          { ...CAFE, unitPrice: "18,90", total: "37,80" },
          { ...LEITE, qty: "1", total: "4,79", unitPrice: "4,79" },
        ],
        "42,59",
      ),
    ],
    [
      B_KEY,
      receipt(
        B_KEY,
        "MERCADO CARO",
        "22222222000122",
        "19/09/2026 10:00:00",
        [
          { ...CAFE, unitPrice: "21,90", total: "43,80" },
          { ...LEITE, qty: "1", total: "4,59", unitPrice: "4,59" },
          { ...BANANA, unit: "UN", qty: "1", unitPrice: "5,99", total: "5,99" },
        ],
        "54,38",
      ),
    ],
  ]);
  return setup({ pages });
}

describe("market comparison", () => {
  test("ranks stores by how much more the shared basket costs than the cheapest option", async () => {
    const { call, db } = twoMarkets();
    for (const key of [A_OLD, A_NEW, B_KEY]) {
      expect((await call("POST", "/api/receipts", { url: qrUrl(key) })).status).toBe(201);
    }
    // Prices only compare across markets once the same product is merged in one canonical product.
    const aliases = db
      .query(
        `SELECT s.name AS storeName, a.description, a.product_id AS id
         FROM product_aliases a JOIN stores s ON s.id = a.store_id ORDER BY a.id`,
      )
      .all() as { storeName: string; description: string; id: number }[];
    for (const description of [CAFE.name, LEITE.name, BANANA.name]) {
      const target = aliases.find((a) => a.storeName === "MERCADO BARATO" && a.description === description);
      const source = aliases.find((a) => a.storeName === "MERCADO CARO" && a.description === description);
      expect(target && source).toBeTruthy();
      const merged = await call("POST", `/api/products/${target?.id}/merge`, { sourceIds: [source?.id] });
      expect(merged.status).toBe(200);
    }

    const { status, body } = await call("GET", "/api/markets/compare");
    expect(status).toBe(200);
    // CAFE and LEITE are sold in both markets with the same unit; BANANA differs by unit.
    expect(body.productsConsidered).toBe(2);
    expect(body.stores).toEqual([
      {
        id: expect.any(Number),
        name: "MERCADO BARATO",
        items: 2,
        basketCents: 2369,
        cheapestCents: 2349,
        extraCents: 20,
        extraRatio: 20 / 2349,
        bestCount: 1,
      },
      {
        id: expect.any(Number),
        name: "MERCADO CARO",
        items: 2,
        basketCents: 2649,
        cheapestCents: 2349,
        extraCents: 300,
        extraRatio: 300 / 2349,
        bestCount: 1,
      },
    ]);
  });

  test("ignores products found in only one store and returns an empty ranking without overlap", async () => {
    const key = makeKey({ number: "000000604", cnpj: "33333333000133" });
    const pages = new Map([
      [key, receipt(key, "MERCADO SOLO", "33333333000133", "20/09/2026 10:00:00", [CAFE, LEITE], "95,28")],
    ]);
    const { call } = setup({ pages });
    await call("POST", "/api/receipts", { url: qrUrl(key) });
    expect((await call("GET", "/api/markets/compare")).body).toEqual({
      productsConsidered: 0,
      stores: [],
      split: {
        items: [],
        totalCents: 0,
        bestSingleCents: null,
        bestSingleStore: null,
        savingsCents: null,
      },
    });
  });
});
