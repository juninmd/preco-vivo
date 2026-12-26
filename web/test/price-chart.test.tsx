import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { PricePoint } from "../src/api";
import { nearestIndex, readPoint } from "../src/chart";
import { PriceChart } from "../src/components/PriceChart";

const point = (receiptId: number, date: string, unitPriceCents: number, storeName = "MERCADO EXEMPLO"): PricePoint => ({
  receiptId,
  issuedAt: `${date}T10:00:00-03:00`,
  unitPriceCents,
  qty: 1,
  unit: "UN",
  storeName,
});
const POINTS = [
  point(1, "2026-07-04", 1890),
  point(2, "2026-10-17", 2490, "ATACADO EXEMPLO"),
  point(3, "2026-12-20", 2390),
];
// Intl uses a non-breaking space after R$.
const plain = (s: string) => s.replace(/\u00a0/g, " ");

describe("nearestIndex", () => {
  test("picks the closest point, clamps outside the line and prefers the latest on a tie", () => {
    const xs = [66, 200, 388];
    expect([0, 120, 140, 290, 999].map((x) => nearestIndex(xs, x))).toEqual([0, 0, 1, 1, 2]);
    expect(nearestIndex([100, 200], 150)).toBe(1);
  });
});

describe("readPoint", () => {
  test("says price, date, store and the change since the first purchase", () => {
    const r = readPoint(POINTS, 1);
    expect(plain(r.price)).toBe("R$ 24,90/UN");
    expect(r).toMatchObject({
      where: "17/10/26 · ATACADO EXEMPLO",
      versusFirst: "+31,7% desde a primeira",
      tag: "Maior preço",
    });
    expect(readPoint(POINTS, 0)).toMatchObject({ versusFirst: "primeira compra", tag: "Menor preço" });
    expect(readPoint(POINTS, 2).tag).toBeNull();
  });
  test("a price that never changed has no lowest nor highest", () => {
    const flat = [point(1, "2026-07-04", 500), point(2, "2026-08-04", 500)];
    expect(readPoint(flat, 1)).toMatchObject({ versusFirst: "igual à primeira compra", tag: null });
  });
});

test("the chart opens on the latest purchase and is reachable without a mouse", () => {
  const html = plain(renderToStaticMarkup(<PriceChart points={POINTS} />));
  expect(html).toContain('type="range"');
  expect(html).toContain('aria-valuetext="R$ 23,90/UN, 20/12/26 · MERCADO EXEMPLO, +26,5% desde a primeira"');
  expect(html).toContain("<strong>R$ 23,90/UN</strong>");
});
