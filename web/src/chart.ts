import type { PricePoint } from "./api";
import { day, money, percent, variation } from "./format";

/** Index of the point closest to `x`; on a tie, the most recent one. */
export function nearestIndex(xs: number[], x: number): number {
  let best = 0;
  for (const [i, value] of xs.entries()) {
    if (Math.abs(value - x) <= Math.abs((xs[best] as number) - x)) best = i;
  }
  return best;
}

export type PointReading = { price: string; where: string; versusFirst: string; tag: string | null };

/** What the chart says about one purchase, shown under the line and read aloud by screen readers. */
export function readPoint(points: PricePoint[], index: number): PointReading {
  const point = points[index] as PricePoint;
  const first = points[0] as PricePoint;
  const prices = points.map((p) => p.unitPriceCents);
  const [lo, hi] = [Math.min(...prices), Math.max(...prices)];
  const change = variation(first.unitPriceCents, point.unitPriceCents);
  const extreme = point.unitPriceCents === lo ? "Menor preço" : point.unitPriceCents === hi ? "Maior preço" : null;
  return {
    price: `${money(point.unitPriceCents)}/${point.unit}`,
    where: `${day(point.issuedAt)} · ${point.storeName}`,
    versusFirst:
      index === 0
        ? "primeira compra"
        : change === 0
          ? "igual à primeira compra"
          : `${percent(change)} desde a primeira`,
    tag: lo === hi ? null : extreme,
  };
}
