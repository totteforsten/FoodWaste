import { Pencil, Plus } from "lucide-react";
import { requireRole, type Session } from "@/lib/auth";
import { can, OUTLET_TYPES } from "@/lib/domain";
import { vesselsWithOutlets } from "@/lib/queries";
import { OUTLET_LABEL, label } from "@/lib/i18n";
import { Empty, PageHead } from "@/components/ui";
import { DialogButton, Submit } from "@/components/client";
import { saveOutletAction, saveVesselAction } from "../../actions";

export const metadata = { title: "Fartyg" };
type Vessel = Awaited<ReturnType<typeof vesselsWithOutlets>>[number];

function StatusSelect({ s, active }: { s: Session; active: boolean }) {
  const { t } = s;
  return (
    <label className="field"><span>{t("Status", "Status")}</span>
      <select name="active" defaultValue={active ? "on" : "off"}><option value="on">{t("Aktiv", "Active")}</option><option value="off">{t("Dold – visas inte vid registrering", "Hidden – not shown when registering")}</option></select>
    </label>
  );
}

function VesselForm({ s, vessel }: { s: Session; vessel?: Vessel }) {
  const { t } = s;
  return (
    <form action={saveVesselAction} className="stack">
      {vessel && <input type="hidden" name="id" value={vessel.id} />}
      <div className="form-grid">
        <label className="field"><span>{t("Namn", "Name")}</span><input name="name" required defaultValue={vessel?.name ?? ""} /></label>
        <label className="field"><span>{t("IMO-nummer", "IMO number")}</span><input name="imo" inputMode="numeric" defaultValue={vessel?.imo ?? ""} /><small>{t("Används i MARPOL-exporten", "Used in the MARPOL export")}</small></label>
        <label className="field"><span>{t("Från hamn", "From port")}</span><input name="routeFrom" defaultValue={vessel?.routeFrom ?? ""} /></label>
        <label className="field"><span>{t("Till hamn", "To port")}</span><input name="routeTo" defaultValue={vessel?.routeTo ?? ""} /></label>
        <label className="field"><span>{t("Passagerarkapacitet", "Passenger capacity")}</span><input name="paxCapacity" inputMode="numeric" defaultValue={vessel?.paxCapacity ?? ""} /></label>
        {vessel && <StatusSelect s={s} active={vessel.active} />}
      </div>
      <div className="dlg-foot"><Submit>{t("Spara", "Save")}</Submit></div>
    </form>
  );
}

function OutletForm({ s, vesselId, outlet }: { s: Session; vesselId: string; outlet?: Vessel["outlets"][number] }) {
  const { t, locale } = s;
  return (
    <form action={saveOutletAction} className="stack">
      {outlet && <input type="hidden" name="id" value={outlet.id} />}
      <input type="hidden" name="vesselId" value={vesselId} />
      <div className="form-grid">
        <label className="field"><span>{t("Namn", "Name")}</span><input name="name" required defaultValue={outlet?.name ?? ""} placeholder={t("t.ex. Taste Buffé", "e.g. Taste Buffet")} /></label>
        <label className="field"><span>{t("Typ", "Type")}</span>
          <select name="type" defaultValue={outlet?.type ?? "buffet"}>{OUTLET_TYPES.map(o => <option key={o} value={o}>{OUTLET_LABEL[o][locale]}</option>)}</select>
        </label>
        {outlet && <StatusSelect s={s} active={outlet.active} />}
      </div>
      <div className="dlg-foot"><Submit>{t("Spara", "Save")}</Submit></div>
    </form>
  );
}

export default async function FleetPage() {
  const s = await requireRole(can.manage);
  const { t, locale } = s;
  const admin = can.admin(s.user.role);
  const vessels = await vesselsWithOutlets(s, { includeInactive: true });

  return (
    <>
      <PageHead title={admin ? t("Fartyg & serveringsställen", "Vessels & outlets") : t("Serveringsställen", "Outlets")}
        sub={t("Serveringsställen är platserna svinnet registreras på: byssan, buffén, baren, personalmässen.", "Outlets are the places waste is registered at: the galley, the buffet, the bar, the crew mess.")}>
        {admin && <DialogButton className="btn primary" title={t("Nytt fartyg", "New vessel")} label={<><Plus size={18} aria-hidden /> {t("Nytt fartyg", "New vessel")}</>}><VesselForm s={s} /></DialogButton>}
      </PageHead>
      <div className="stack">
        {vessels.length === 0 && <div className="card"><Empty title={t("Inga fartyg", "No vessels")} /></div>}
        {vessels.map(v => (
          <section className="card" key={v.id} style={{ opacity: v.active ? 1 : 0.6 }}>
            <div className="card-head">
              <div>
                <h2>{v.name} {!v.active && <span className="tag">{t("Dold", "Hidden")}</span>}</h2>
                <p>{[v.routeFrom && v.routeTo ? `${v.routeFrom} – ${v.routeTo}` : null, v.imo ? `IMO ${v.imo}` : null].filter(Boolean).join(" · ") || t("Ingen rutt angiven", "No route set")}</p>
              </div>
              <div className="row">
                <DialogButton title={t("Nytt serveringsställe", "New outlet")} label={<><Plus size={16} aria-hidden /> {t("Serveringsställe", "Outlet")}</>}><OutletForm s={s} vesselId={v.id} /></DialogButton>
                {admin && <DialogButton className="icon-btn" title={v.name} label={<Pencil size={17} aria-label={t("Ändra fartyg", "Edit vessel")} />}><VesselForm s={s} vessel={v} /></DialogButton>}
              </div>
            </div>
            <div className="list">
              {v.outlets.map(o => (
                <div className="list-item" key={o.id} style={{ opacity: o.active ? 1 : 0.55 }}>
                  <div className="grow"><strong>{o.name}</strong> {!o.active && <span className="tag">{t("Dold", "Hidden")}</span>}<div className="small muted">{label(OUTLET_LABEL, o.type, locale)}</div></div>
                  <DialogButton className="icon-btn" title={o.name} label={<Pencil size={17} aria-label={t("Ändra", "Edit")} />}><OutletForm s={s} vesselId={v.id} outlet={o} /></DialogButton>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
