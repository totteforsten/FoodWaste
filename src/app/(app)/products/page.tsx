import { asc, eq } from "drizzle-orm";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { requireRole, type Session } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { can } from "@/lib/domain";
import { num } from "@/lib/format";
import { Empty, PageHead } from "@/components/ui";
import { ConfirmSubmit, DialogButton, Submit } from "@/components/client";
import { deleteContainerAction, saveContainerAction, saveProductAction } from "../../actions";

export const metadata = { title: "Produkter" };

function ProductForm({ s, p }: { s: Session; p?: typeof schema.products.$inferSelect }) {
  const { t } = s;
  return (
    <form action={saveProductAction} className="stack">
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="form-grid">
        <label className="field"><span>{t("Namn", "Name")}</span><input name="name" required defaultValue={p?.name ?? ""} /></label>
        <label className="field"><span>{t("Kostnad per kg ({c})", "Cost per kg ({c})", { c: s.org.currency })}</span><input name="costPerKg" inputMode="decimal" defaultValue={p?.costPerKg ?? ""} /><small>{t("Tomt = organisationens standardkostnad", "Empty = the organisation's default cost")}</small></label>
        {p && <label className="field"><span>{t("Status", "Status")}</span><select name="active" defaultValue={p.active ? "on" : "off"}><option value="on">{t("Aktiv", "Active")}</option><option value="off">{t("Dold", "Hidden")}</option></select></label>}
      </div>
      <div className="dlg-foot"><Submit>{t("Spara", "Save")}</Submit></div>
    </form>
  );
}

function ContainerForm({ s, c }: { s: Session; c?: typeof schema.containers.$inferSelect }) {
  const { t } = s;
  return (
    <form action={saveContainerAction} className="stack">
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="form-grid">
        <label className="field"><span>{t("Namn", "Name")}</span><input name="name" required defaultValue={c?.name ?? ""} placeholder="GN 1/1 65 mm" /></label>
        <label className="field"><span>{t("Tomvikt (kg)", "Empty weight (kg)")}</span><input name="tareKg" inputMode="decimal" required defaultValue={c?.tareKg ?? ""} /></label>
      </div>
      <div className="dlg-foot"><Submit>{t("Spara", "Save")}</Submit></div>
    </form>
  );
}

export default async function ProductsPage() {
  const s = await requireRole(can.admin);
  const { t, locale } = s;
  const d = await db();
  const [products, containers] = await Promise.all([
    d.select().from(schema.products).where(eq(schema.products.orgId, s.org.id)).orderBy(asc(schema.products.name)),
    d.select().from(schema.containers).where(eq(schema.containers.orgId, s.org.id)).orderBy(asc(schema.containers.name))
  ]);
  return (
    <>
      <PageHead title={t("Produkter & kärl", "Products & containers")} sub={t("Valfria hjälpmedel: produkter ger rätt kostnad och visar vad som slängs mest, kärl drar av tomvikten automatiskt.", "Optional helpers: products give the right cost and show what is wasted most, containers subtract the empty weight automatically.")} />
      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h2>{t("Produkter", "Products")}</h2>
            <DialogButton title={t("Ny produkt", "New product")} label={<><Plus size={16} aria-hidden /> {t("Lägg till", "Add")}</>}><ProductForm s={s} /></DialogButton></div>
          {products.length === 0 ? <Empty title={t("Inga produkter", "No products")} /> : (
            <div className="list">{products.map(p => (
              <div className="list-item" key={p.id} style={{ opacity: p.active ? 1 : 0.55 }}>
                <div className="grow"><strong>{p.name}</strong><div className="small muted">{p.costPerKg == null ? t("Standardkostnad", "Default cost") : `${num(p.costPerKg, locale)} ${s.org.currency}/kg`}</div></div>
                <DialogButton className="icon-btn" title={p.name} label={<Pencil size={17} aria-label={t("Ändra", "Edit")} />}><ProductForm s={s} p={p} /></DialogButton>
              </div>
            ))}</div>
          )}
        </section>
        <section className="card">
          <div className="card-head"><h2>{t("Kärl", "Containers")}</h2>
            <DialogButton title={t("Nytt kärl", "New container")} label={<><Plus size={16} aria-hidden /> {t("Lägg till", "Add")}</>}><ContainerForm s={s} /></DialogButton></div>
          {containers.length === 0 ? <Empty title={t("Inga kärl", "No containers")} /> : (
            <div className="list">{containers.map(c => (
              <div className="list-item" key={c.id}>
                <div className="grow"><strong>{c.name}</strong><div className="small muted">{num(c.tareKg, locale, 2)} kg</div></div>
                <DialogButton className="icon-btn" title={c.name} label={<Pencil size={17} aria-label={t("Ändra", "Edit")} />}>
                  <ContainerForm s={s} c={c} />
                  <form action={deleteContainerAction}><input type="hidden" name="id" value={c.id} /><ConfirmSubmit message={t("Ta bort kärlet?", "Remove the container?")}><Trash2 size={15} aria-hidden /> {t("Ta bort", "Remove")}</ConfirmSubmit></form>
                </DialogButton>
              </div>
            ))}</div>
          )}
        </section>
      </div>
    </>
  );
}
