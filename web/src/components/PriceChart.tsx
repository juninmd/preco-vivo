import { Badge } from "@juninmd/sonido";
import { type PointerEvent, useId, useState } from "react";
import type { PricePoint } from "../api";
import { nearestIndex, readPoint } from "../chart";
import { day, money, percent, variation } from "../format";

const W = 400;
const H = 220;
const PAD = { top: 16, right: 12, bottom: 30, left: 66 };

export function PriceChart({ points }: { points: PricePoint[] }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const hintId = useId();
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return <p className="muted">Sem compras registradas.</p>;
  if (points.length === 1) {
    return (
      <p className="card muted">
        Primeira compra registrada:{" "}
        <strong>
          {money(first.unitPriceCents)}/{first.unit}
        </strong>{" "}
        em {day(first.issuedAt)} no {first.storeName}. A linha de preço aparece a partir da segunda nota.
      </p>
    );
  }

  const series = points.map((p) => ({ ...p, t: new Date(p.issuedAt).getTime() }));
  const times = series.map((p) => p.t);
  const prices = series.map((p) => p.unitPriceCents);
  const [t0, t1] = [Math.min(...times), Math.max(...times)];
  const [lo, hi] = [Math.min(...prices), Math.max(...prices)];
  const yPad = Math.max((hi - lo) * 0.15, hi * 0.05, 1);
  const [y0, y1] = [Math.max(0, lo - yPad), hi + yPad];

  const x = (t: number) => PAD.left + (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)) * (W - PAD.left - PAD.right);
  const y = (c: number) => PAD.top + (1 - (c - y0) / (y1 - y0)) * (H - PAD.top - PAD.bottom);
  const path = series.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.unitPriceCents).toFixed(1)}`).join(" ");
  const ticks = [y0, (y0 + y1) / 2, y1];
  const change = percent(variation(first.unitPriceCents, last.unitPriceCents));
  const summary = `Preço foi de ${money(first.unitPriceCents)} em ${day(first.issuedAt)} para ${money(last.unitPriceCents)} em ${day(last.issuedAt)} (${change}); mínimo ${money(lo)}, máximo ${money(hi)}.`;

  // Starts on the latest purchase: the price that matters most when standing in the store.
  const selected = Math.min(chosen ?? series.length - 1, series.length - 1);
  const current = series[selected] ?? last;
  const reading = readPoint(points, selected);
  const cx = x(new Date(current.issuedAt).getTime());
  const cy = y(current.unitPriceCents);

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = ((e.clientX - box.left) / box.width) * W;
    setChosen(
      nearestIndex(
        series.map((p) => x(p.t)),
        at,
      ),
    );
  };

  return (
    <figure className="chart">
      {/* The slider gives the chart keyboard and screen reader access; the drawing handles mouse and touch. */}
      <input
        type="range"
        className="sr-only"
        min={0}
        max={series.length - 1}
        step={1}
        value={selected}
        onChange={(e) => setChosen(Number(e.target.value))}
        aria-label="Compra em destaque no gráfico"
        aria-valuetext={`${reading.price}, ${reading.where}, ${reading.versusFirst}${reading.tag ? `, ${reading.tag.toLowerCase()}` : ""}`}
        aria-describedby={hintId}
      />
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={summary}
        onPointerDown={pick}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons > 0) && pick(e)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text className="axis" x={PAD.left - 8} y={y(t) + 4} textAnchor="end">
              {money(Math.round(t))}
            </text>
          </g>
        ))}
        <text className="axis" x={PAD.left} y={H - 10}>
          {day(first.issuedAt)}
        </text>
        <text className="axis" x={W - PAD.right} y={H - 10} textAnchor="end">
          {day(last.issuedAt)}
        </text>
        <path className="line" d={path} />
        <line className="guide" x1={cx} x2={cx} y1={PAD.top} y2={H - PAD.bottom} />
        {series.map((p) => (
          <circle
            key={`${p.receiptId}-${p.unit}`}
            className="dot"
            cx={x(p.t)}
            cy={y(p.unitPriceCents)}
            r={series.length > 40 ? 3 : 5}
          />
        ))}
        <circle className="dot current" cx={cx} cy={cy} r={8} />
      </svg>
      <div className="chart-reading">
        <p>
          <strong>{reading.price}</strong>{" "}
          {reading.tag && <Badge tone={reading.tag === "Menor preço" ? "success" : "danger"}>{reading.tag}</Badge>}
        </p>
        <p className="muted small">{reading.where}</p>
        <p className="muted small">{reading.versusFirst}</p>
      </div>
      <figcaption className="muted small">
        {summary} <span id={hintId}>Toque ou arraste no gráfico para ver cada compra.</span>
      </figcaption>
    </figure>
  );
}
