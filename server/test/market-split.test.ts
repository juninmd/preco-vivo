import { describe, expect, test } from "bun:test";
import { buildNfceHtml, type FixtureItem, makeKey, qrUrl } from "./fixtures/nfce-sp";
import { setup } from "./helpers";

const item = (name: string, code: string, unit: string, price: string, qty = "1"): FixtureItem => {
  const cents = Math.round(Number(price.replace(",", ".")) * 100) * Number(qty.replace(",", "."));
  const total = (cents / 100).toFixed(2).replace(".", ",");
  return { name, code, qty, unit, unitPrice: price, total };
};

const receipt = (key: string, storeName: string, cnpj: string, issued: string, items: FixtureItem[]): string => {
  const totalCents = items.reduce(
    (sum, it) => sum + Math.round(Number(it.unitPrice.replace(",", ".")) * 100) * Number(it.qty.replace(",", ".")),
    0,
  );
  const total = (totalCents / 100).toFixed(2).replace(".", ",");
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
};

const PRODUCTS = [
  { name: "CAFE PILAO TRAD 500G", code: "1" },
  { name: "LEITE ITALAC INT 1L", code: "2" },
  { name: "FEIJAO CAMIL 1KG", code: "3" },
];

function shopWith(storeItems: Record<string, Record<string, string>>) {
  const pages = new Map<string, string>();
  const keys: string[] = [];
  let n = 0;
  for (const [store, prices] of Object.entries(storeItems)) {
    n++;
    const key = makeKey({ number: `00000090${n}`, cnpj: `11111111000${n}11` });
    keys.push(key);
    const items = PRODUCTS.filter((p) => prices[p.name]).map((p) =>
      item(p.name, p.code, "UN", prices[p.name] ?? "0,00"),
    );
    pages.set(key, receipt(key, store, `11111111000${n}11`, `${String(n).padStart(2, "0")}/09/2026 10:00:00`, items));
  }
  return { ...setup({ pages }), keys };
}

async function importAndMerge(
  setupResult: ReturnType<typeof setup>,
  keys: string[],
  names: string[] = PRODUCTS.map((p) => p.name),
) {
  const { call, db } = setupResult;
  for (const key of keys) expect((await call("POST", "/api/receipts", { url: qrUrl(key) })).status).toBe(201);
  const aliases = db
    .query("SELECT store_id AS storeId, description, product_id AS productId FROM product_aliases ORDER BY id")
    .all() as { storeId: number; description: string; productId: number }[];
  for (const name of names) {
    const group = aliases.filter((a) => a.description === name);
    const [target, ...sources] = group;
    if (!target || sources.length === 0) continue;
    const res = await call("POST", `/api/products/${target.productId}/merge`, {
      sourceIds: sources.map((s) => s.productId),
    });
    expect(res.status).toBe(200);
  }
}

describe("optimized basket split", () => {
  const stores = {
    "MERCADO A": {
      "CAFE PILAO TRAD 500G": "18,00",
      "LEITE ITALAC INT 1L": "5,50",
      "FEIJAO CAMIL 1KG": "8,00",
    },
    "MERCADO B": {
      "CAFE PILAO TRAD 500G": "22,00",
      "LEITE ITALAC INT 1L": "4,00",
      "FEIJAO CAMIL 1KG": "9,00",
    },
    "MERCADO C": {
      "CAFE PILAO TRAD 500G": "20,00",
      "FEIJAO CAMIL 1KG": "8,00",
    },
  };

  test("picks the cheapest store per product and reveals savings over the best single market", async () => {
    const s = shopWith(stores);
    await importAndMerge(s, s.keys);
    const { status, body } = await s.call("GET", "/api/markets/compare");
    expect(status).toBe(200);
    expect(body.productsConsidered).toBe(3);
    expect(body.split).toEqual({
      items: [
        {
          productId: expect.any(Number),
          name: "LEITE ITALAC INT 1L",
          unit: "UN",
          storeId: expect.any(Number),
          storeName: "MERCADO B",
          priceCents: 400,
          highCents: 550,
          storeCount: 2,
        },
        {
          productId: expect.any(Number),
          name: "CAFE PILAO TRAD 500G",
          unit: "UN",
          storeId: expect.any(Number),
          storeName: "MERCADO A",
          priceCents: 1800,
          highCents: 2200,
          storeCount: 3,
        },
        {
          productId: expect.any(Number),
          name: "FEIJAO CAMIL 1KG",
          unit: "UN",
          storeId: expect.any(Number),
          storeName: "MERCADO A",
          priceCents: 800,
          highCents: 900,
          storeCount: 3,
        },
      ],
      totalCents: 3000,
      bestSingleCents: 3150,
      bestSingleStore: "MERCADO A",
      savingsCents: 150,
    });
  });

  test("breaks price ties by store name and ignores partial stores when picking the best single market", async () => {
    const s = shopWith({
      "MERCADO Z": { "CAFE PILAO TRAD 500G": "10,00", "LEITE ITALAC INT 1L": "4,00" },
      "MERCADO B": { "CAFE PILAO TRAD 500G": "10,00", "LEITE ITALAC INT 1L": "6,00" },
      "MERCADO PARCIAL": { "CAFE PILAO TRAD 500G": "10,50" },
    });
    await importAndMerge(s, s.keys);
    const { body } = await s.call("GET", "/api/markets/compare");
    expect(body.productsConsidered).toBe(2);
    expect(body.split.items.map((i: { storeName: string; priceCents: number }) => [i.storeName, i.priceCents])).toEqual(
      [
        ["MERCADO Z", 400],
        ["MERCADO B", 1000],
      ],
    );
    expect(body.split.totalCents).toBe(1400);
    expect(body.split.bestSingleStore).toBe("MERCADO Z");
    expect(body.split.bestSingleCents).toBe(1400);
    expect(body.split.savingsCents).toBe(0);
  });

  test("returns no single-market comparison when no store carries every shared product", async () => {
    const s = shopWith({
      "MERCADO A": { "CAFE PILAO TRAD 500G": "10,00", "LEITE ITALAC INT 1L": "5,00" },
      "MERCADO B": { "CAFE PILAO TRAD 500G": "12,00", "FEIJAO CAMIL 1KG": "8,00" },
      "MERCADO C": { "LEITE ITALAC INT 1L": "4,00", "FEIJAO CAMIL 1KG": "9,00" },
    });
    await importAndMerge(s, s.keys);
    const { body } = await s.call("GET", "/api/markets/compare");
    expect(body.productsConsidered).toBe(3);
    expect(body.split.items).toHaveLength(3);
    expect(body.split.totalCents).toBe(2200);
    expect(body.split.bestSingleCents).toBeNull();
    expect(body.split.bestSingleStore).toBeNull();
    expect(body.split.savingsCents).toBeNull();
  });

  test("refreshes the split when a newer receipt changes the latest price", async () => {
    const s = shopWith({
      "MERCADO A": { "CAFE PILAO TRAD 500G": "10,00" },
      "MERCADO B": { "CAFE PILAO TRAD 500G": "12,00" },
    });
    await importAndMerge(s, s.keys);
    const first = await s.call("GET", "/api/markets/compare");
    expect(first.body.split.items[0]).toMatchObject({ storeName: "MERCADO A", priceCents: 1000 });

    const cnpj = "11111111000111";
    const newerKey = makeKey({ number: "000000999", cnpj });
    s.pages.set(
      newerKey,
      receipt(newerKey, "MERCADO A", cnpj, "20/09/2026 10:00:00", [item("CAFE PILAO TRAD 500G", "1", "UN", "13,00")]),
    );
    expect((await s.call("POST", "/api/receipts", { url: qrUrl(newerKey) })).status).toBe(201);

    const second = await s.call("GET", "/api/markets/compare");
    expect(second.body.split.items[0]).toMatchObject({ storeName: "MERCADO B", priceCents: 1200 });
  });
});
