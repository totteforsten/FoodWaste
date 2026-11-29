import Link from "next/link";
import { and, count, eq, isNotNull } from "drizzle-orm";
import { Lightbulb, PlusCircle, Users as UsersIcon } from "lucide-react";
import { requireSession, type Session } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { can } from "@/lib/domain";
import { readFilters, rangeOf } from "@/lib/filters";
import { breakdown, byVessel, byWeekday, comparison, daily, pctChange, voyagesMissingCovers, BENCHMARK_G_PER_COVER } from "@/lib/stats";
import { recentEntries, startOfToday, vesselsWithOutlets } from "@/lib/queries";
import { CATEGORY_LABEL, REASON_LABEL, label } from "@/lib/i18n";
import { kg, money, num } from "@/lib/format";
import { BarList, Delta, PageHead, Stat } from "@/components/ui";
import { FilterBar } from "@/components/FilterBar";
import { TrendChart } from "@/components/TrendChart";
import { EntryList } from "@/components/EntryList";

export default async function HomePage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const s = await requireSession();
  return s.user.role === "crew" ? <CrewHome s={s} /> : <Dashboard s={s} q={searchParams} />;
}

/** Crew see one big button and what they have registered today. */
async function CrewHome({ s }: { s: Session }) {
  const { t, locale } = s;
  const since = startOfToday(s.org.timezone);
  const [mine, all] = await Promise.all([
    recentEntries(s, { since, mineOnly: true, limit: 30 }),
    recentEntries(s, { since, limit: 500 })
  ]);
  const mineKg = mine.reduce((sum, r) => sum + r.entry.weightKg, 0);
  const allKg = all.reduce((sum, r) => sum + r.entry.weightKg, 0);
  return (
    <div className="stack">
      <PageHead title={t("Hej {name}!", "Hi {name}!", { name: s.user.name.split(" ")[0] })} sub={t("Varje registrering hjälper oss att slänga mindre mat.", "Every entry helps us throw away less food.")} />
      <Link href="/register" className="btn primary xl block"><PlusCircle size={24} aria-hidden /> {t("Registrera svinn", "Register waste")}</Link>
      <div className="stats">
        <Stat label={t("Du har registrerat idag", "You have registered today")} value={num(mineKg, locale, 1)} unit="kg" sub={t("{n} registreringar", "{n} entries", { n: mine.length })} />
        <Stat label={t("Hela fartyget idag", "Whole vessel today")} value={num(allKg, locale, 1)} unit="kg" sub={t("{n} registreringar", "{n} entries", { n: all.length })} />
      </div>
      <section className="card">
        <div className="card-head"><h2>{t("Dina registreringar idag", "Your entries today")}</h2></div>
        <EntryList rows={mine} s={s} back="/" empty={t("Du har inte registrerat något idag.", "You have not registered anything today.")} />
      </section>
    </div>
  );
}

async function Dashboard({ s, q }: { s: Session; q: Record<string, string | undefined> }) {
  const { t, locale } = s;
  const f = readFilters(s, q);
  const range = rangeOf(s, f);
  const advanced = f.view === "advanced";
  const fleet = !f.vesselId;

  const [vessels, cmp, series, cats, missing, league, extra] = await Promise.all([
    vesselsWithOutlets(s),
    comparison(range),
    daily(range),
    breakdown(range, "category"),
    voyagesMissingCovers(s.org.id, f.vesselId, new Date(Date.now() - 14 * 86400_000)),
    fleet ? byVessel(range) : Promise.resolve([]),
    advanced
      ? Promise.all([breakdown(range, "outletId"), breakdown(range, "reason"), breakdown(range, "productId"), byWeekday(range), productNames(s)])
      : Promise.resolve(null)
  ]);
  const { now, before } = cmp;
  const g = now.gPerCover;
  const target = s.org.targetG, baseline = s.org.baselineG;
  const scopeName = f.vesselId ? vessels.find(v => v.id === f.vesselId)?.name ?? "" : s.org.name;
  const vsPrev = t("mot föregående {d} dagar", "vs previous {d} days", { d: f.days });
  const outletName = new Map(vessels.flatMap(v => v.outlets.map(o => [o.id, fleet ? `${o.name} · ${v.name.split(" ").pop()}` : o.name])));

  // Plain-language takeaways, most useful first.
  const insights: string[] = [];
  const top = cats[0];
  if (top && now.kg > 0) insights.push(t("{c} står för {p} % av svinnet. Börja där.", "{c} accounts for {p}% of the waste. Start there.", { c: label(CATEGORY_LABEL, top.key, locale), p: num((top.kg / now.kg) * 100, locale) }));
  const gChange = pctChange(g, before.gPerCover);
  if (gChange != null && Math.abs(gChange) >= 0.03) insights.push(gChange < 0
    ? t("Svinnet per gäst har minskat {p} % jämfört med föregående period. Bra jobbat!", "Waste per guest is down {p}% compared with the previous period. Well done!", { p: num(Math.abs(gChange) * 100, locale) })
    : t("Svinnet per gäst har ökat {p} % jämfört med föregående period.", "Waste per guest is up {p}% compared with the previous period.", { p: num(gChange * 100, locale) }));
  if (g != null) insights.push(g <= target
    ? t("Målet på {t} g per gäst är nått.", "The target of {t} g per guest has been reached.", { t: num(target, locale) })
    : t("{d} g kvar till målet på {t} g per gäst.", "{d} g to go to the target of {t} g per guest.", { d: num(g - target, locale), t: num(target, locale) }));
  if (now.cost > 0) insights.push(t("I den här takten motsvarar svinnet cirka {m} per år.", "At this pace the waste equals about {m} per year.", { m: money((now.cost / f.days) * 365, s.org.currency, locale) }));

  const meterMax = Math.max(baseline, g ?? 0, target) * 1.12;
  const pct = (v: number) => `${Math.min(100, (v / meterMax) * 100)}%`;

  return (
    <>
      <PageHead eyebrow={scopeName} title={t("Översikt", "Overview")} sub={t("Hur mycket mat och dryck som slängs – och vart det är på väg.", "How much food and drink is thrown away – and where it is heading.")}>
        {can.write(s.user.role) && <Link href="/register" className="btn primary"><PlusCircle size={18} aria-hidden /> {t("Registrera svinn", "Register waste")}</Link>}
      </PageHead>

      {can.admin(s.user.role) && !s.org.isDemo && <Checklist s={s} />}

      {missing > 0 && can.manage(s.user.role) && (
        <div className="banner warn no-print" style={{ marginBottom: 18 }}>
          <UsersIcon size={20} aria-hidden />
          <div className="grow">
            <strong>{t("{n} turer saknar antal gäster", "{n} voyages have no guest count", { n: missing })}</strong><br />
            {t("Utan gäster kan vi inte räkna gram per gäst.", "Without guests we cannot calculate grams per guest.")}
          </div>
          <Link href="/voyages" className="btn sm">{t("Fyll i nu", "Fill in now")}</Link>
        </div>
      )}

      <FilterBar s={s} f={f} path="/" vessels={vessels} viewToggle />

      {now.entries === 0 && before.entries === 0 ? (
        <div className="card empty">
          <strong>{t("Inga registreringar ännu", "No entries yet")}</strong>
          {t("När besättningen börjar registrera fylls översikten på automatiskt.", "As soon as the crew starts registering, this overview fills in automatically.")}
        </div>
      ) : (
        <div className="stack">
          <div className="stats">
            <Stat hero label={t("Svinn per gäst", "Waste per guest")} value={g == null ? "–" : num(g, locale)} unit={g == null ? undefined : "g"}
              sub={g == null ? t("Fyll i antal gäster under Turer", "Enter guest counts under Voyages") : <><Delta change={gChange} locale={locale} /> <span>{vsPrev}</span></>} />
            <Stat label={t("Totalt svinn", "Total waste")} value={num(now.kg, locale)} unit="kg"
              sub={<><Delta change={pctChange(now.kg, before.kg)} locale={locale} /> <span>{t("{n} registreringar", "{n} entries", { n: num(now.entries, locale) })}</span></>} />
            <Stat label={t("Kostnad", "Cost")} value={money(now.cost, s.org.currency, locale)}
              sub={<><Delta change={pctChange(now.cost, before.cost)} locale={locale} /> {now.costPerCover != null && <span>{t("{m} per gäst", "{m} per guest", { m: new Intl.NumberFormat(locale === "sv" ? "sv-SE" : "en-GB", { style: "currency", currency: s.org.currency, maximumFractionDigits: 2 }).format(now.costPerCover) })}</span>}</>} />
            <Stat label={t("Klimatavtryck", "Climate footprint")} value={num(now.co2e / 1000, locale, 1)} unit={t("ton CO₂e", "t CO₂e")}
              sub={t("{f} kg CO₂e per kg svinn", "{f} kg CO₂e per kg of waste", { f: num(s.org.emissionFactor, locale, 1) })} />
          </div>

          <div className="grid-2">
            <section className="card">
              <div className="card-head"><h2>{t("Vägen mot målet", "Progress towards the target")}</h2><p>{t("gram per gäst", "grams per guest")}</p></div>
              {g == null ? <div className="empty">{t("Visas när gäster har rapporterats.", "Shown once guests have been reported.")}</div> : (
                <>
                  <div className="meter" role="img" aria-label={t("Nu {g} g, mål {t} g, startvärde {b} g", "Now {g} g, target {t} g, baseline {b} g", { g: num(g, locale), t: num(target, locale), b: num(baseline, locale) })}>
                    <div className="meter-fill" style={{ width: pct(g) }} />
                    <div className="meter-pin" style={{ left: pct(target) }}><span className="up">{t("Mål", "Target")} {num(target, locale)} g</span></div>
                    <div className="meter-pin" style={{ left: pct(baseline) }}><span className="down">{t("Start", "Baseline")} {num(baseline, locale)} g</span></div>
                  </div>
                  <p className="small muted">{t("Nu: {g} g per gäst. Branschsnitt för restaurang och storkök: {b} g (IFWC 2021).", "Now: {g} g per guest. Hospitality and food service average: {b} g (IFWC 2021).", { g: num(g, locale), b: BENCHMARK_G_PER_COVER })}</p>
                </>
              )}
            </section>
            <section className="card">
              <div className="card-head"><h2><Lightbulb size={18} aria-hidden style={{ verticalAlign: "-3px" }} /> {t("Det viktigaste just nu", "What matters right now")}</h2></div>
              <ul className="stack-sm" style={{ margin: 0, paddingLeft: 20 }}>{insights.map(i => <li key={i}>{i}</li>)}</ul>
            </section>
          </div>

          <section className="card">
            <div className="card-head"><h2>{t("Utveckling dag för dag", "Day by day")}</h2></div>
            <TrendChart data={series.map(d => ({ day: d.day, kg: d.kg, g: d.g }))} target={target} locale={locale} />
          </section>

          <div className={fleet ? "grid-2" : ""}>
            <section className="card">
              <div className="card-head"><h2>{t("Var uppstår svinnet?", "Where does the waste arise?")}</h2></div>
              <BarList locale={locale} empty={t("Inget att visa", "Nothing to show")} rows={cats.map(c => ({ name: label(CATEGORY_LABEL, c.key, locale), value: c.kg }))} />
            </section>
            {fleet && (
              <section className="card">
                <div className="card-head"><h2>{t("Fartyg", "Vessels")}</h2><p>{t("lägst svinn per gäst först", "lowest waste per guest first")}</p></div>
                <div className="table-wrap">
                  <table className="t">
                    <thead><tr><th>{t("Fartyg", "Vessel")}</th><th className="right">kg</th><th className="right">{t("g per gäst", "g per guest")}</th></tr></thead>
                    <tbody>
                      {league.map(v => (
                        <tr key={v.id}>
                          <td><Link href={`/?vessel=${v.id}${f.days !== 30 ? `&days=${f.days}` : ""}`}><strong>{v.name}</strong></Link></td>
                          <td className="right tnum">{num(v.kg, locale)}</td>
                          <td className="right tnum">{v.gPerCover == null ? "–" : <span className={`tag ${v.gPerCover <= target ? "good" : v.gPerCover > baseline ? "bad" : "warn"}`}>{num(v.gPerCover, locale)} g</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>

          {extra && (
            <>
              <div className="grid-2">
                <section className="card">
                  <div className="card-head"><h2>{t("Serveringsställen", "Outlets")}</h2></div>
                  <BarList locale={locale} empty="–" rows={extra[0].slice(0, 8).map(o => ({ name: outletName.get(o.key ?? "") ?? "–", value: o.kg }))} />
                </section>
                <section className="card">
                  <div className="card-head"><h2>{t("Orsaker", "Reasons")}</h2></div>
                  <BarList locale={locale} empty="–" rows={extra[1].slice(0, 8).map(r => ({ name: r.key ? label(REASON_LABEL, r.key, locale) : t("Ingen orsak angiven", "No reason given"), value: r.kg }))} />
                </section>
              </div>
              <div className="grid-2">
                <section className="card">
                  <div className="card-head"><h2>{t("Produkter", "Products")}</h2></div>
                  <BarList locale={locale} empty={t("Inga produkter angivna", "No products given")} rows={extra[2].filter(p => p.key).slice(0, 8).map(p => ({ name: extra[4].get(p.key!) ?? "–", value: p.kg }))} />
                </section>
                <section className="card">
                  <div className="card-head"><h2>{t("Veckodagar", "Weekdays")}</h2></div>
                  <BarList locale={locale} empty="–" rows={extra[3].map(w => ({ name: weekday(w.dow, locale), value: w.kg }))} />
                </section>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}

function weekday(isoDow: number, locale: string) {
  const s = new Intl.DateTimeFormat(locale === "sv" ? "sv-SE" : "en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, isoDow)));
  return s[0].toUpperCase() + s.slice(1);
}

async function productNames(s: Session) {
  const d = await db();
  const rows = await d.select({ id: schema.products.id, name: schema.products.name }).from(schema.products).where(eq(schema.products.orgId, s.org.id));
  return new Map(rows.map(r => [r.id, r.name]));
}

/** First-week guide for a new organisation. Disappears when everything is done. */
async function Checklist({ s }: { s: Session }) {
  const { t } = s;
  const d = await db();
  const n = async (q: Promise<Array<{ n: number }>>) => (await q)[0].n;
  const [people, stations, entries, guests] = await Promise.all([
    n(d.select({ n: count() }).from(schema.users).where(eq(schema.users.orgId, s.org.id))),
    n(d.select({ n: count() }).from(schema.devices).where(eq(schema.devices.orgId, s.org.id))),
    n(d.select({ n: count() }).from(schema.wasteEntries).where(eq(schema.wasteEntries.orgId, s.org.id))),
    n(d.select({ n: count() }).from(schema.voyages).where(and(eq(schema.voyages.orgId, s.org.id), isNotNull(schema.voyages.covers))))
  ]);
  const steps = [
    { done: people > 1, href: "/people", text: t("Lägg till servicechef och besättning", "Add a service manager and crew") },
    { done: stations > 0, href: "/settings#station", text: t("Gör surfplattan i byssan till en station (PIN-inloggning)", "Turn the galley tablet into a station (PIN sign-in)") },
    { done: entries > 0, href: "/register", text: t("Gör första registreringen", "Make the first entry") },
    { done: guests > 0, href: "/voyages", text: t("Lägg in en tur med antal gäster", "Add a voyage with a guest count") }
  ];
  if (steps.every(x => x.done)) return null;
  return (
    <section className="card no-print" style={{ marginBottom: 18 }}>
      <div className="card-head"><h2>{t("Kom igång", "Get started")}</h2><p>{t("{a} av {b} klart", "{a} of {b} done", { a: steps.filter(x => x.done).length, b: steps.length })}</p></div>
      <ol className="steps">
        {steps.map(x => <li key={x.href} className={x.done ? "done" : ""}>{x.done ? x.text : <Link href={x.href}><strong>{x.text}</strong></Link>}</li>)}
      </ol>
    </section>
  );
}
