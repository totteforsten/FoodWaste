import { eq } from "drizzle-orm";
import { Download, FileSpreadsheet, Printer, ShieldCheck, Wallet } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { can } from "@/lib/domain";
import { readFilters, rangeOf } from "@/lib/filters";
import { breakdown, byVessel, comparison, pctChange, sustainability } from "@/lib/stats";
import { vesselsWithOutlets } from "@/lib/queries";
import { CATEGORY_LABEL, DESTINATION_LABEL, REASON_LABEL, label } from "@/lib/i18n";
import { money, num } from "@/lib/format";
import { BarList, Delta, PageHead, Stat } from "@/components/ui";
import { FilterBar } from "@/components/FilterBar";
import { PrintButton } from "@/components/PrintButton";

export const metadata = { title: "Rapporter" };

export default async function ReportsPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const s = await requireRole(can.analyze);
  const { t, locale } = s;
  const f = readFilters(s, searchParams);
  const range = rangeOf(s, f);
  const d = await db();
  const [vessels, cmp, sus, cats, reasons, products, league, names] = await Promise.all([
    vesselsWithOutlets(s), comparison(range), sustainability(range), breakdown(range, "category"),
    breakdown(range, "reason"), breakdown(range, "productId"), byVessel(range),
    d.select({ id: schema.products.id, name: schema.products.name }).from(schema.products).where(eq(schema.products.orgId, s.org.id))
  ]);
  const { now, before } = cmp;
  const g = now.gPerCover;
  const { baselineG: baseline, targetG: target } = s.org;
  // Share of the way from baseline to target that has been covered.
  const progress = g == null || baseline <= target ? null : Math.max(0, Math.min(1, (baseline - g) / (baseline - target)));
  const productName = new Map(names.map(p => [p.id, p.name]));
  const qs = `days=${f.days}${f.vesselId ? `&vesselId=${f.vesselId}` : ""}${locale === "sv" ? "&excel=1" : ""}`;
  const exports = [
    { kind: "entries", icon: FileSpreadsheet, title: t("Alla registreringar", "All entries"), text: t("Rådata, en rad per registrering. Öppnas direkt i Excel.", "Raw data, one row per entry. Opens directly in Excel.") },
    { kind: "flw", icon: Download, title: t("Hållbarhetsredovisning (FLW)", "Sustainability reporting (FLW)"), text: t("Enligt Food Loss & Waste-standarden: material, skede, omhändertagande, mängd.", "Following the Food Loss & Waste Standard: material, stage, destination, quantity.") },
    { kind: "marpol", icon: ShieldCheck, title: t("MARPOL Annex V", "MARPOL Annex V"), text: t("Underlag till avfallsdagboken, kategori B (matavfall), med kg och m³.", "Supporting data for the Garbage Record Book, category B (food waste), with kg and m³.") },
    { kind: "finance", icon: Wallet, title: t("Ekonomi", "Finance"), text: t("Kostnad per fartyg, serveringsställe och typ.", "Cost per vessel, outlet and type.") }
  ];

  return (
    <>
      <PageHead title={t("Rapporter", "Reports")} sub={t("Resultat, måluppfyllelse och färdiga exporter för ekonomi, hållbarhet och myndigheter.", "Results, progress and ready-made exports for finance, sustainability and authorities.")}>
        <PrintButton label={t("Skriv ut", "Print")}><Printer size={18} aria-hidden /></PrintButton>
      </PageHead>
      <FilterBar s={s} f={f} path="/reports" vessels={vessels} />
      <div className="stack">
        <div className="stats">
          <Stat label={t("Svinn per gäst", "Waste per guest")} value={g == null ? "–" : num(g, locale)} unit={g == null ? undefined : "g"} sub={<Delta change={pctChange(g, before.gPerCover)} locale={locale} suffix={t("mot föregående period", "vs previous period")} />} />
          <Stat label={t("Totalt svinn", "Total waste")} value={num(now.kg, locale)} unit="kg" sub={<Delta change={pctChange(now.kg, before.kg)} locale={locale} suffix={t("mot föregående period", "vs previous period")} />} />
          <Stat label={t("Kostnad", "Cost")} value={money(now.cost, s.org.currency, locale)} sub={now.revenue > 0 ? t("{p} % av mat- & dryckesintäkten", "{p}% of food & beverage revenue", { p: num((now.cost / now.revenue) * 100, locale, 1) }) : undefined} />
          <Stat label={t("Gäster", "Guests")} value={num(now.covers, locale)} sub={t("{n} turer", "{n} voyages", { n: now.voyages })} />
        </div>

        <div className="grid-3">
          <Stat label={t("Vägen till målet", "Progress to target")} value={progress == null ? "–" : num(progress * 100, locale)} unit={progress == null ? undefined : "%"}
            sub={t("från {b} g till {t} g per gäst", "from {b} g to {t} g per guest", { b: num(baseline, locale), t: num(target, locale) })} />
          <Stat label={t("Går till återvinning", "Diverted from disposal")} value={sus.diversionRate == null ? "–" : num(sus.diversionRate * 100, locale)} unit={sus.diversionRate == null ? undefined : "%"}
            sub={t("biogas, kompost, foder eller donation", "biogas, compost, feed or donation")} />
          <Stat label={t("Möjligt att undvika", "Avoidable")} value={sus.avoidableShare == null ? "–" : num(sus.avoidableShare * 100, locale)} unit={sus.avoidableShare == null ? undefined : "%"}
            sub={t("allt utom rens, skal och ben", "everything except trim, peel and bones")} />
        </div>

        <div className="grid-2">
          <section className="card"><div className="card-head"><h2>{t("Typ av svinn", "Type of waste")}</h2></div>
            <BarList locale={locale} empty="–" rows={cats.map(c => ({ name: label(CATEGORY_LABEL, c.key, locale), value: c.kg }))} /></section>
          <section className="card"><div className="card-head"><h2>{t("Orsaker", "Reasons")}</h2></div>
            <BarList locale={locale} empty="–" rows={reasons.slice(0, 8).map(r => ({ name: r.key ? label(REASON_LABEL, r.key, locale) : t("Ingen orsak angiven", "No reason given"), value: r.kg }))} /></section>
        </div>
        <div className="grid-2">
          <section className="card"><div className="card-head"><h2>{t("Mest slängda produkter", "Most wasted products")}</h2></div>
            <BarList locale={locale} empty={t("Inga produkter angivna", "No products given")} rows={products.filter(p => p.key).slice(0, 8).map(p => ({ name: productName.get(p.key!) ?? "–", value: p.kg }))} /></section>
          <section className="card"><div className="card-head"><h2>{t("Omhändertagande", "Destination")}</h2></div>
            <BarList locale={locale} empty="–" rows={sus.destinations.map(x => ({ name: label(DESTINATION_LABEL, x.key, locale), value: x.kg }))} /></section>
        </div>

        {league.length > 1 && (
          <section className="card">
            <div className="card-head"><h2>{t("Fartyg", "Vessels")}</h2></div>
            <div className="table-wrap"><table className="t">
              <thead><tr><th>{t("Fartyg", "Vessel")}</th><th className="right">{t("Svinn", "Waste")}</th><th className="right">{t("Gäster", "Guests")}</th><th className="right">{t("g per gäst", "g per guest")}</th><th className="right">{t("Kostnad", "Cost")}</th></tr></thead>
              <tbody>{league.map(v => (
                <tr key={v.id}><td><strong>{v.name}</strong></td><td className="right tnum">{num(v.kg, locale)} kg</td><td className="right tnum">{num(v.covers, locale)}</td>
                  <td className="right tnum">{v.gPerCover == null ? "–" : `${num(v.gPerCover, locale)} g`}</td><td className="right tnum">{money(v.cost, s.org.currency, locale)}</td></tr>
              ))}</tbody>
            </table></div>
          </section>
        )}

        <section className="card no-print">
          <div className="card-head"><h2>{t("Ladda ner", "Download")}</h2><p>{t("Gäller vald period och valt fartyg", "For the selected period and vessel")}</p></div>
          <div className="grid-2">
            {exports.map(x => (
              <a key={x.kind} href={`/api/v1/exports/${x.kind}?${qs}`} className="list-item" style={{ color: "inherit", border: "1px solid var(--line)", borderRadius: 14, padding: 14 }}>
                <span className="dot"><x.icon size={20} aria-hidden /></span>
                <div className="grow"><strong>{x.title}</strong><div className="small muted">{x.text}</div></div>
                <Download size={18} className="muted" aria-hidden />
              </a>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
