"use client";

import { useState } from "react";
import { makeT, type Locale } from "@/lib/i18n";
import { num } from "@/lib/format";

interface Point { day: string; kg: number; g: number | null }

/** Daily waste as thin bars. One measure at a time (never two y-axes); the toggle switches measure. */
export function TrendChart({ data, target, locale }: { data: Point[]; target: number; locale: Locale }) {
  const t = makeT(locale);
  const hasGuests = data.some(d => d.g != null);
  const [metric, setMetric] = useState<"g" | "kg">(hasGuests ? "g" : "kg");
  const [hover, setHover] = useState<number | null>(null);

  const W = 760, H = 250, L = 44, R = 12, T = 14, B = 28;
  const values = data.map(d => (metric === "g" ? d.g : d.kg));
  const rawMax = Math.max(...values.map(v => v ?? 0), metric === "g" ? target * 1.15 : 0, 1);
  const step = niceStep(rawMax / 4);
  const max = Math.ceil(rawMax / step) * step;
  const slot = (W - L - R) / Math.max(data.length, 1);
  const bw = Math.max(2, Math.min(18, slot - 2));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const labelEvery = Math.ceil(data.length / 8);
  const fmtDay = (iso: string) => new Intl.DateTimeFormat(locale === "sv" ? "sv-SE" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
  const unit = metric === "g" ? t("g per gäst", "g per guest") : "kg";

  return (
    <div>
      <div className="between" style={{ marginBottom: 10 }}>
        <div className="seg" role="group" aria-label={t("Mått", "Measure")}>
          <button type="button" aria-pressed={metric === "g"} disabled={!hasGuests} onClick={() => setMetric("g")}>{t("Gram per gäst", "Grams per guest")}</button>
          <button type="button" aria-pressed={metric === "kg"} onClick={() => setMetric("kg")}>{t("Kilo per dag", "Kilos per day")}</button>
        </div>
        {!hasGuests && <span className="small muted">{t("Rapportera gäster per tur för att se gram per gäst", "Report guests per voyage to see grams per guest")}</span>}
      </div>
      <div className="chart-scroll"><div className="chart" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Svinn per dag", "Waste per day")}>
          {Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step).map(v => (
            <g key={v}>
              <line className="grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
              <text className="axis" x={L - 8} y={y(v) + 4} textAnchor="end">{num(v, locale)}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const v = values[i];
            const x = L + i * slot + (slot - bw) / 2;
            const h = v ? Math.max(2, H - B - y(v)) : 0;
            const r = Math.min(4, bw / 2, h);
            return (
              <g key={d.day}>
                {v != null && v > 0 && (
                  <path className={`mark${hover != null && hover !== i ? " dim" : ""}`}
                    d={`M${x},${H - B} V${H - B - h + r} Q${x},${H - B - h} ${x + r},${H - B - h} H${x + bw - r} Q${x + bw},${H - B - h} ${x + bw},${H - B - h + r} V${H - B} Z`} />
                )}
                {i % labelEvery === 0 && <text className="axis" x={x + bw / 2} y={H - 8} textAnchor="middle">{fmtDay(d.day)}</text>}
                <rect x={L + i * slot} y={T} width={slot} height={H - T - B} fill="transparent"
                  onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => setHover(i)} tabIndex={0}
                  aria-label={`${fmtDay(d.day)}: ${v == null ? "–" : num(v, locale, 1)} ${unit}`} />
              </g>
            );
          })}
          {metric === "g" && (
            <g>
              <line className="target" x1={L} x2={W - R} y1={y(target)} y2={y(target)} />
              <text className="target-label" x={W - R} y={y(target) - 6} textAnchor="end">{t("Mål", "Target")} {num(target, locale)} g</text>
            </g>
          )}
        </svg>
        {hover != null && (
          <div className="chart-tip" style={{ left: `${((L + hover * slot + slot / 2) / W) * 100}%`, top: `${(y(values[hover] ?? 0) / H) * 100}%` }}>
            {fmtDay(data[hover].day)}
            <b>{values[hover] == null ? t("Inga gäster rapporterade", "No guests reported") : `${num(values[hover]!, locale, 1)} ${unit}`}</b>
          </div>
        )}
      </div></div>
    </div>
  );
}

function niceStep(raw: number) {
  const pow = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}
