import Link from "next/link";
import { and, count, desc, eq, gte } from "drizzle-orm";
import { Camera, Pencil, Trash2 } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { can, CATEGORIES, DESTINATIONS } from "@/lib/domain";
import { readFilters, hrefWith } from "@/lib/filters";
import { vesselsWithOutlets } from "@/lib/queries";
import { CATEGORY_LABEL, DESTINATION_LABEL, REASON_LABEL, label } from "@/lib/i18n";
import { dateTime, kg, money } from "@/lib/format";
import { CategoryDot, Empty, PageHead } from "@/components/ui";
import { FilterBar } from "@/components/FilterBar";
import { ConfirmSubmit, DialogButton, Submit } from "@/components/client";
import { deleteEntryAction, updateEntryAction } from "../../actions";

export const metadata = { title: "Registreringar" };
const PAGE = 50;

export default async function EntriesPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const s = await requireRole(can.analyze);
  const { t, locale } = s;
  const f = readFilters(s, searchParams);
  const category = (CATEGORIES as readonly string[]).includes(searchParams.category ?? "") ? searchParams.category! : undefined;
  const page = Math.max(1, Number(searchParams.page) || 1);
  const w = schema.wasteEntries;
  const where = and(
    eq(w.orgId, s.org.id), gte(w.occurredAt, new Date(Date.now() - f.days * 86400_000)),
    f.vesselId ? eq(w.vesselId, f.vesselId) : undefined, category ? eq(w.category, category) : undefined
  );
  const d = await db();
  const [vessels, rows, [{ n }]] = await Promise.all([
    vesselsWithOutlets(s),
    d.select({ e: w, outlet: schema.outlets.name, vessel: schema.vessels.name, product: schema.products.name }).from(w)
      .innerJoin(schema.outlets, eq(schema.outlets.id, w.outletId))
      .innerJoin(schema.vessels, eq(schema.vessels.id, w.vesselId))
      .leftJoin(schema.products, eq(schema.products.id, w.productId))
      .where(where).orderBy(desc(w.occurredAt)).limit(PAGE).offset((page - 1) * PAGE),
    d.select({ n: count() }).from(w).where(where)
  ]);
  const base = hrefWith("/entries", f, {});
  const link = (extra: Record<string, string | undefined>) => {
    const u = new URLSearchParams(base.split("?")[1] ?? "");
    for (const [k, v] of Object.entries({ category, ...extra })) if (v) u.set(k, v); else u.delete(k);
    return u.size ? `/entries?${u}` : "/entries";
  };
  const fleet = !f.vesselId;
  const manage = can.manage(s.user.role);

  return (
    <>
      <PageHead title={t("Registreringar", "Entries")} sub={t("Allt som har registrerats. Rätta eller ta bort det som blev fel.", "Everything that has been registered. Correct or remove mistakes.")} />
      <FilterBar s={s} f={f} path="/entries" vessels={vessels} />
      <div className="chips no-print" style={{ marginBottom: 16 }}>
        <Link className="chip" aria-pressed={!category} href={link({ category: undefined, page: undefined })}>{t("Alla typer", "All types")}</Link>
        {CATEGORIES.map(c => <Link key={c} className="chip" aria-pressed={category === c} href={link({ category: c, page: undefined })}>{CATEGORY_LABEL[c][locale]}</Link>)}
      </div>
      <section className="card">
        <div className="card-head"><h2>{t("{n} registreringar", "{n} entries", { n })}</h2></div>
        {rows.length === 0 ? <Empty title={t("Inga registreringar i urvalet", "No entries in this selection")} /> : (
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>{t("Tid", "Time")}</th><th>{t("Typ", "Type")}</th><th className="right">{t("Vikt", "Weight")}</th>
                  <th>{t("Var", "Where")}</th><th>{t("Orsak", "Reason")}</th><th>{t("Av", "By")}</th><th className="right">{t("Kostnad", "Cost")}</th>{manage && <th />}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ e, outlet, vessel, product }) => (
                  <tr key={e.id}>
                    <td className="nowrap">{dateTime(e.occurredAt, locale, s.org.timezone)}</td>
                    <td>
                      <div className="row" style={{ flexWrap: "nowrap", gap: 8 }}>
                        <CategoryDot category={e.category} size={16} />
                        <div><strong>{label(CATEGORY_LABEL, e.category, locale)}</strong>{product && <div className="small muted">{product}</div>}</div>
                      </div>
                    </td>
                    <td className="right tnum nowrap"><strong>{kg(e.weightKg, locale)}</strong></td>
                    <td>{outlet}{fleet && <div className="small muted">{vessel}</div>}</td>
                    <td>{e.reason ? label(REASON_LABEL, e.reason, locale) : <span className="muted">–</span>}{e.notes && <div className="small muted">{e.notes}</div>}</td>
                    <td className="nowrap">{e.createdByName ?? "–"} {e.source === "api" && <span className="tag blue">API</span>} {e.hasPhoto && <a href={`/api/v1/waste/${e.id}/photo`} target="_blank" aria-label={t("Visa foto", "View photo")}><Camera size={15} /></a>}</td>
                    <td className="right tnum nowrap">{money(e.cost, s.org.currency, locale)}</td>
                    {manage && (
                      <td className="right nowrap">
                        <DialogButton className="icon-btn" title={t("Ändra registrering", "Edit entry")} label={<Pencil size={17} aria-label={t("Ändra", "Edit")} />}>
                          <form action={updateEntryAction} className="stack">
                            <input type="hidden" name="id" value={e.id} />
                            <div className="form-grid">
                              <label className="field"><span>{t("Vikt (kg)", "Weight (kg)")}</span><input name="weightKg" inputMode="decimal" defaultValue={String(e.weightKg).replace(".", locale === "sv" ? "," : ".")} required /></label>
                              <label className="field"><span>{t("Typ", "Type")}</span>
                                <select name="category" defaultValue={e.category}>{CATEGORIES.map(c => <option key={c} value={c}>{CATEGORY_LABEL[c][locale]}</option>)}</select>
                              </label>
                              <label className="field"><span>{t("Omhändertagande", "Destination")}</span>
                                <select name="destination" defaultValue={e.destination}>{DESTINATIONS.map(x => <option key={x} value={x}>{DESTINATION_LABEL[x][locale]}</option>)}</select>
                              </label>
                            </div>
                            <label className="field"><span>{t("Anteckning", "Note")}</span><input name="notes" defaultValue={e.notes ?? ""} maxLength={300} /></label>
                            <div className="dlg-foot"><Submit>{t("Spara", "Save")}</Submit></div>
                          </form>
                          <form action={deleteEntryAction}>
                            <input type="hidden" name="id" value={e.id} />
                            <ConfirmSubmit message={t("Ta bort registreringen?", "Remove this entry?")}><Trash2 size={15} aria-hidden /> {t("Ta bort registreringen", "Remove entry")}</ConfirmSubmit>
                          </form>
                        </DialogButton>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {n > PAGE && (
        <div className="between no-print" style={{ marginTop: 14 }}>
          {page > 1 ? <Link className="btn ghost sm" href={link({ page: String(page - 1) })}>← {t("Nyare", "Newer")}</Link> : <span />}
          <span className="small muted">{t("Sida {a} av {b}", "Page {a} of {b}", { a: page, b: Math.ceil(n / PAGE) })}</span>
          {page * PAGE < n ? <Link className="btn ghost sm" href={link({ page: String(page + 1) })}>{t("Äldre", "Older")} →</Link> : <span />}
        </div>
      )}
    </>
  );
}
