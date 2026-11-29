import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { can } from "@/lib/domain";
import Link from "next/link";
import { readFilters, hrefWith } from "@/lib/filters";
import { vesselsWithOutlets } from "@/lib/queries";
import { dateTime, localInput, num } from "@/lib/format";
import { Empty, PageHead } from "@/components/ui";
import { FilterBar } from "@/components/FilterBar";
import { ConfirmSubmit, DialogButton, Submit } from "@/components/client";
import { deleteVoyageAction, saveVoyageAction, setCoversAction } from "../../actions";
import type { T } from "@/lib/i18n";

export const metadata = { title: "Turer" };
const PAGE = 30;

type Voyage = typeof schema.voyages.$inferSelect;
type Vessel = Awaited<ReturnType<typeof vesselsWithOutlets>>[number];

function VoyageForm({ t, tz, vessels, voyage, last }: { t: T; tz: string; vessels: Vessel[]; voyage?: Voyage; last?: Voyage }) {
  const v = vessels.find(x => x.id === (voyage?.vesselId ?? vessels[0]?.id));
  // A new sailing usually goes back the way the last one came.
  const from = voyage?.departurePort ?? last?.arrivalPort ?? v?.routeFrom ?? "";
  const to = voyage?.arrivalPort ?? last?.departurePort ?? v?.routeTo ?? "";
  return (
    <form action={saveVoyageAction} className="stack">
      {voyage && <input type="hidden" name="id" value={voyage.id} />}
      <div className="form-grid">
        {vessels.length > 1 && !voyage
          ? <label className="field"><span>{t("Fartyg", "Vessel")}</span><select name="vesselId">{vessels.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          : <input type="hidden" name="vesselId" value={voyage?.vesselId ?? v?.id ?? ""} />}
        <label className="field"><span>{t("Avgång", "Departure")}</span><input type="datetime-local" name="departureAt" required defaultValue={localInput(voyage?.departureAt ?? new Date(), tz)} /></label>
        <label className="field"><span>{t("Från", "From")}</span><input name="departurePort" required defaultValue={from} /></label>
        <label className="field"><span>{t("Till", "To")}</span><input name="arrivalPort" required defaultValue={to} /></label>
        <label className="field"><span>{t("Passagerare", "Passengers")}</span><input name="pax" inputMode="numeric" defaultValue={voyage?.pax ?? ""} /></label>
        <label className="field"><span>{t("Gäster som åt", "Guests served")}</span><input name="covers" inputMode="numeric" defaultValue={voyage?.covers ?? ""} /><small>{t("Antal serverade måltider", "Number of meals served")}</small></label>
        <label className="field"><span>{t("Mat- & dryckesintäkt", "Food & beverage revenue")}</span><input name="revenue" inputMode="decimal" defaultValue={voyage?.revenue ?? ""} /></label>
        <label className="field"><span>{t("Turnummer", "Voyage number")}</span><input name="reference" defaultValue={voyage?.reference ?? ""} placeholder={t("Skapas automatiskt", "Created automatically")} /></label>
      </div>
      <div className="dlg-foot"><Submit>{t("Spara tur", "Save voyage")}</Submit></div>
    </form>
  );
}

export default async function VoyagesPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const s = await requireRole(can.analyze);
  const { t, locale } = s;
  const f = readFilters(s, searchParams);
  const manage = can.manage(s.user.role);
  const page = Math.max(1, Number(searchParams.page) || 1);
  const d = await db();
  const v = schema.voyages;
  const [vessels, fetched] = await Promise.all([
    vesselsWithOutlets(s),
    d.select().from(v).where(and(eq(v.orgId, s.org.id), gte(v.departureAt, new Date(Date.now() - f.days * 86400_000)), f.vesselId ? eq(v.vesselId, f.vesselId) : undefined))
      .orderBy(desc(v.departureAt)).limit(PAGE + 1).offset((page - 1) * PAGE)
  ]);
  const voyages = fetched.slice(0, PAGE);
  const pageHref = (n: number) => `${hrefWith("/voyages", f, {})}${hrefWith("/voyages", f, {}).includes("?") ? "&" : "?"}page=${n}`;
  const waste = voyages.length
    ? await d.select({ id: schema.wasteEntries.voyageId, kg: sql<number>`coalesce(sum(${schema.wasteEntries.weightKg}),0)::float8`.mapWith(Number) })
      .from(schema.wasteEntries).where(inArray(schema.wasteEntries.voyageId, voyages.map(x => x.id))).groupBy(schema.wasteEntries.voyageId)
    : [];
  const kgBy = new Map(waste.map(x => [x.id, x.kg]));
  const vesselName = new Map(vessels.map(x => [x.id, x.name]));
  const fleet = !f.vesselId && vessels.length > 1;
  const editable = vessels.filter(x => can.admin(s.user.role) || x.id === s.vesselScope);

  return (
    <>
      <PageHead title={t("Turer & gäster", "Voyages & guests")} sub={t("Fyll i hur många gäster som åt på varje tur. Det är talet som gör svinnet jämförbart.", "Enter how many guests ate on each voyage. That is the number that makes waste comparable.")}>
        {manage && editable.length > 0 && (
          <DialogButton className="btn primary" title={t("Ny tur", "New voyage")} label={<><Plus size={18} aria-hidden /> {t("Ny tur", "New voyage")}</>}>
            <VoyageForm t={t} tz={s.org.timezone} vessels={editable} last={voyages.find(x => x.vesselId === editable[0].id)} />
          </DialogButton>
        )}
      </PageHead>
      <FilterBar s={s} f={f} path="/voyages" vessels={vessels} />
      <section className="card">
        {voyages.length === 0 ? (
          <Empty title={t("Inga turer i perioden", "No voyages in this period")}>
            {t("Lägg till turer här, eller låt bokningssystemet skicka dem via API:et.", "Add voyages here, or let the booking system send them through the API.")}
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>{t("Avgång", "Departure")}</th><th>{t("Sträcka", "Route")}</th><th className="right">{t("Passagerare", "Passengers")}</th>
                  <th>{t("Gäster som åt", "Guests served")}</th><th className="right">{t("Svinn", "Waste")}</th><th className="right">{t("g per gäst", "g per guest")}</th>{manage && <th />}
                </tr>
              </thead>
              <tbody>
                {voyages.map(x => {
                  const kgs = kgBy.get(x.id) ?? 0;
                  const g = x.covers ? (kgs * 1000) / x.covers : null;
                  const mine = editable.some(e => e.id === x.vesselId);
                  return (
                    <tr key={x.id}>
                      <td className="nowrap"><strong>{dateTime(x.departureAt, locale, s.org.timezone)}</strong><div className="small muted">{x.reference}</div></td>
                      <td>{x.departurePort} → {x.arrivalPort}{fleet && <div className="small muted">{vesselName.get(x.vesselId)}</div>}</td>
                      <td className="right tnum">{x.pax == null ? "–" : num(x.pax, locale)}</td>
                      <td>
                        {manage && mine ? (
                          <form action={setCoversAction} className="row" style={{ flexWrap: "nowrap", gap: 6 }}>
                            <input type="hidden" name="id" value={x.id} />
                            <input className="input" name="covers" inputMode="numeric" defaultValue={x.covers ?? ""} placeholder={t("Antal", "Count")} aria-label={t("Gäster som åt", "Guests served")}
                              style={{ width: 96, minHeight: 38, borderColor: x.covers == null ? "var(--amber)" : undefined }} />
                            <Submit className="btn ghost sm"><Check size={15} aria-label={t("Spara", "Save")} /></Submit>
                          </form>
                        ) : x.covers == null ? <span className="tag warn">{t("Saknas", "Missing")}</span> : <span className="tnum">{num(x.covers, locale)}</span>}
                      </td>
                      <td className="right tnum nowrap">{num(kgs, locale, 1)} kg</td>
                      <td className="right tnum">{g == null ? "–" : <span className={`tag ${g <= s.org.targetG ? "good" : g > s.org.baselineG ? "bad" : "warn"}`}>{num(g, locale)} g</span>}</td>
                      {manage && (
                        <td className="right nowrap">
                          {mine && (
                            <DialogButton className="icon-btn" title={t("Ändra tur", "Edit voyage")} label={<Pencil size={17} aria-label={t("Ändra", "Edit")} />}>
                              <VoyageForm t={t} tz={s.org.timezone} vessels={editable} voyage={x} />
                              <form action={deleteVoyageAction}>
                                <input type="hidden" name="id" value={x.id} />
                                <ConfirmSubmit message={t("Ta bort turen? Registreringarna finns kvar.", "Remove the voyage? Its entries are kept.")}><Trash2 size={15} aria-hidden /> {t("Ta bort turen", "Remove voyage")}</ConfirmSubmit>
                              </form>
                            </DialogButton>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {(page > 1 || fetched.length > PAGE) && (
        <div className="between no-print" style={{ marginTop: 14 }}>
          {page > 1 ? <Link className="btn ghost sm" href={pageHref(page - 1)}>← {t("Nyare", "Newer")}</Link> : <span />}
          {fetched.length > PAGE ? <Link className="btn ghost sm" href={pageHref(page + 1)}>{t("Äldre", "Older")} →</Link> : <span />}
        </div>
      )}
    </>
  );
}
