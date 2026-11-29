import { asc, eq, and } from "drizzle-orm";
import { requireRole } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { can } from "@/lib/domain";
import { recentEntries, startOfToday, vesselsWithOutlets } from "@/lib/queries";
import { kg } from "@/lib/format";
import { PageHead } from "@/components/ui";
import { Register } from "@/components/Register";
import { EntryList } from "@/components/EntryList";

export const metadata = { title: "Registrera" };

export default async function RegisterPage() {
  const s = await requireRole(can.write);
  const { t, locale } = s;
  const d = await db();
  const [vessels, products, containers, today] = await Promise.all([
    vesselsWithOutlets(s),
    d.select({ id: schema.products.id, name: schema.products.name }).from(schema.products)
      .where(and(eq(schema.products.orgId, s.org.id), eq(schema.products.active, true))).orderBy(asc(schema.products.name)),
    d.select().from(schema.containers).where(eq(schema.containers.orgId, s.org.id)).orderBy(asc(schema.containers.name)),
    recentEntries(s, { since: startOfToday(s.org.timezone), limit: 8 })
  ]);
  const total = today.reduce((sum, r) => sum + r.entry.weightKg, 0);

  return (
    <>
      <PageHead title={t("Registrera svinn", "Register waste")} sub={t("Välj typ, ange mängd, spara. Klart på några sekunder.", "Pick a type, enter the amount, save. Done in seconds.")} />
      <div className="stack">
        <Register
          locale={locale}
          vessels={vessels.map(v => ({ id: v.id, name: v.name, outlets: v.outlets.map(o => ({ id: o.id, name: o.name, type: o.type })) }))}
          products={products}
          containers={containers.map(c => ({ id: c.id, name: c.name, tareKg: c.tareKg }))}
        />
        <section className="card">
          <div className="card-head">
            <h2>{t("Senast idag", "Latest today")}</h2>
            {today.length > 0 && <p>{t("{x} på de senaste {n}", "{x} in the latest {n}", { x: kg(total, locale), n: today.length })}</p>}
          </div>
          <EntryList rows={today} s={s} back="/register" empty={t("Inget registrerat idag ännu.", "Nothing registered today yet.")} />
        </section>
      </div>
    </>
  );
}
