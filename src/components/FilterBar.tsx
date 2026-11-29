import Link from "next/link";
import type { Session } from "@/lib/auth";
import { hrefWith, PERIODS, type Filters } from "@/lib/filters";

/** Period, vessel (fleet roles only) and optional simple/advanced switch. Plain links: no client JS. */
export function FilterBar({ s, f, path, vessels, viewToggle }: { s: Session; f: Filters; path: string; vessels: Array<{ id: string; name: string }>; viewToggle?: boolean }) {
  const { t } = s;
  return (
    <div className="between no-print" style={{ marginBottom: 18 }}>
      <div className="row">
        <div className="seg" role="group" aria-label={t("Period", "Period")}>
          {PERIODS.map(d => (
            <Link key={d} href={hrefWith(path, f, { days: d })} aria-current={f.days === d ? "true" : undefined} scroll={false}>
              {t("{d} dagar", "{d} days", { d })}
            </Link>
          ))}
        </div>
        {!s.vesselScope && vessels.length > 1 && (
          <div className="seg" role="group" aria-label={t("Fartyg", "Vessel")} style={{ flexWrap: "wrap" }}>
            <Link href={hrefWith(path, f, { vesselId: null })} aria-current={!f.vesselId ? "true" : undefined} scroll={false}>{t("Hela flottan", "Whole fleet")}</Link>
            {vessels.map(v => (
              <Link key={v.id} href={hrefWith(path, f, { vesselId: v.id })} aria-current={f.vesselId === v.id ? "true" : undefined} scroll={false}>{v.name}</Link>
            ))}
          </div>
        )}
      </div>
      {viewToggle && (
        <div className="seg" role="group" aria-label={t("Vy", "View")}>
          <Link href={hrefWith(path, f, { view: "simple" })} aria-current={f.view === "simple" ? "true" : undefined} scroll={false}>{t("Enkel", "Simple")}</Link>
          <Link href={hrefWith(path, f, { view: "advanced" })} aria-current={f.view === "advanced" ? "true" : undefined} scroll={false}>{t("Detaljerad", "Detailed")}</Link>
        </div>
      )}
    </div>
  );
}
