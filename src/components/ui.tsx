import type { ReactNode } from "react";
import { ChefHat, Snowflake, Utensils, Soup, Users, Wine, ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { Category } from "@/lib/domain";
import type { Locale } from "@/lib/i18n";
import { num } from "@/lib/format";

export function PageHead({ eyebrow, title, sub, children }: { eyebrow?: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children && <div className="row no-print">{children}</div>}
    </header>
  );
}

const CAT_ICON = { kitchen: ChefHat, storage: Snowflake, buffet: Soup, plate: Utensils, crew: Users, beverage: Wine };

export function CategoryDot({ category, size = 20 }: { category: string; size?: number }) {
  const Icon = CAT_ICON[category as Category] ?? Utensils;
  return <span className={`dot c-${category}`}><Icon size={size} aria-hidden /></span>;
}

export function Stat({ label, value, unit, sub, hero }: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; hero?: boolean }) {
  return (
    <div className={`stat${hero ? " hero" : ""}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}{unit && <small>{unit}</small>}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

/** Change against the previous period. For waste, down is good. */
export function Delta({ change, locale, suffix }: { change: number | null; locale: Locale; suffix?: string }) {
  if (change == null) return null;
  const pct = Math.round(Math.abs(change) * 100);
  const cls = pct === 0 ? "flat" : change < 0 ? "good" : "bad";
  const Icon = pct === 0 ? Minus : change < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <>
      <span className={`delta ${cls}`}><Icon size={13} aria-hidden />{num(pct, locale)} %</span>
      {suffix && <span>{suffix}</span>}
    </>
  );
}

/** Ranked horizontal bars: one hue, value labels in text ink. */
export function BarList({ rows, locale, unit = "kg", empty }: { rows: Array<{ name: string; value: number; note?: string }>; locale: Locale; unit?: string; empty: string }) {
  const max = Math.max(...rows.map(r => r.value), 0);
  const total = rows.reduce((s, r) => s + r.value, 0);
  if (!rows.length || max === 0) return <div className="empty">{empty}</div>;
  return (
    <div className="bars">
      {rows.map(r => (
        <div className="bar-row" key={r.name} title={`${r.name}: ${num(r.value, locale, 1)} ${unit}`}>
          <div className="bar-name">{r.name}</div>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${(r.value / max) * 100}%` }} /></div>
          <div className="bar-val"><b>{num(r.value, locale, r.value < 100 ? 1 : 0)} {unit}</b> · {num(total ? (r.value / total) * 100 : 0, locale)} %</div>
        </div>
      ))}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children}</div>;
}
