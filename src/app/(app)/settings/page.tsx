import { TabletSmartphone, Trash2 } from "lucide-react";
import { getDevice, requireSession } from "@/lib/auth";
import { can, DESTINATIONS } from "@/lib/domain";
import { databaseKind } from "@/lib/db";
import { vesselsWithOutlets } from "@/lib/queries";
import { DESTINATION_LABEL, ROLE_LABEL } from "@/lib/i18n";
import { PageHead } from "@/components/ui";
import { ConfirmSubmit, Submit } from "@/components/client";
import { LocaleSwitch } from "@/components/AuthBits";
import { registerStationAction, removeStationAction, saveOrgAction, saveProfileAction, wipeDemoAction } from "../../actions";

export const metadata = { title: "Inställningar" };

export default async function SettingsPage() {
  const s = await requireSession();
  const { t, locale } = s;
  const admin = can.admin(s.user.role);
  const manage = can.manage(s.user.role);
  const [device, vessels] = await Promise.all([getDevice(), manage ? vesselsWithOutlets(s) : Promise.resolve([])]);
  const dec = (v: number) => String(v).replace(".", locale === "sv" ? "," : ".");

  return (
    <>
      <PageHead title={s.user.role === "crew" ? t("Mitt konto", "My account") : t("Inställningar", "Settings")} />
      <div className="stack">
        <section className="card">
          <div className="card-head"><h2>{t("Mitt konto", "My account")}</h2><p>{ROLE_LABEL[s.user.role][locale]}{s.user.email && ` · ${s.user.email}`}</p></div>
          <form action={saveProfileAction} className="stack">
            <div className="form-grid">
              <label className="field"><span>{t("Namn", "Name")}</span><input name="name" required defaultValue={s.user.name} /></label>
              <label className="field"><span>{t("Ny PIN-kod (4 siffror)", "New PIN (4 digits)")}</span><input name="pin" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" placeholder={s.user.hasPin ? t("Oförändrad", "Unchanged") : "––––"} /></label>
              {s.user.email && <label className="field"><span>{t("Nytt lösenord", "New password")}</span><input name="password" type="password" minLength={8} autoComplete="new-password" placeholder={t("Oförändrat", "Unchanged")} /></label>}
            </div>
            <div className="dlg-foot"><Submit>{t("Spara", "Save")}</Submit></div>
          </form>
          <div className="row" style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--line)" }}>
            <span className="label">{t("Språk", "Language")}</span><LocaleSwitch locale={locale} back="/settings" />
          </div>
        </section>

        {manage && (
          <section className="card" id="station">
            <div className="card-head"><h2><TabletSmartphone size={18} aria-hidden style={{ verticalAlign: "-3px" }} /> {t("Station – delad surfplatta", "Station – shared tablet")}</h2></div>
            <p className="muted" style={{ marginBottom: 14 }}>{t("Gör den här enheten till en station. Då loggar besättningen in genom att trycka på sitt namn och slå sin PIN-kod – inga e-postadresser eller lösenord i byssan.", "Turn this device into a station. Crew then sign in by tapping their name and entering their PIN – no emails or passwords in the galley.")}</p>
            {device ? (
              <div className="between">
                <div className="banner good grow">{t("Den här enheten är station för {v} ({l}).", "This device is a station for {v} ({l}).", { v: device.vesselName, l: device.label })}</div>
                <form action={removeStationAction}><ConfirmSubmit className="btn danger" message={t("Sluta använda den här enheten som station?", "Stop using this device as a station?")}>{t("Stäng av station", "Turn off station")}</ConfirmSubmit></form>
              </div>
            ) : vessels.length === 0 ? <p className="muted">{t("Du behöver vara kopplad till ett fartyg.", "You need to be assigned to a vessel.")}</p> : (
              <form action={registerStationAction} className="form-grid" style={{ alignItems: "end" }}>
                {vessels.length > 1
                  ? <label className="field"><span>{t("Fartyg", "Vessel")}</span><select name="vesselId">{vessels.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
                  : <input type="hidden" name="vesselId" value={vessels[0].id} />}
                <label className="field"><span>{t("Namn på stationen", "Station name")}</span><input name="label" placeholder={t("t.ex. Byssan", "e.g. Galley")} /></label>
                <Submit>{t("Gör till station", "Make this a station")}</Submit>
              </form>
            )}
          </section>
        )}

        {admin && (
          <section className="card">
            <div className="card-head"><h2>{t("Organisation & mål", "Organisation & targets")}</h2></div>
            <form action={saveOrgAction} className="stack">
              <div className="form-grid">
                <label className="field"><span>{t("Namn", "Name")}</span><input name="name" required defaultValue={s.org.name} /></label>
                <label className="field"><span>{t("Mål: gram per gäst", "Target: grams per guest")}</span><input name="targetG" inputMode="decimal" defaultValue={dec(s.org.targetG)} /><small>{t("FN:s mål 12.3: halvera matsvinnet till 2030", "UN target 12.3: halve food waste by 2030")}</small></label>
                <label className="field"><span>{t("Startvärde: gram per gäst", "Baseline: grams per guest")}</span><input name="baselineG" inputMode="decimal" defaultValue={dec(s.org.baselineG)} /><small>{t("Ert läge när ni började mäta", "Where you were when you started measuring")}</small></label>
                <label className="field"><span>{t("Standardkostnad per kg", "Default cost per kg")}</span><input name="costPerKg" inputMode="decimal" defaultValue={dec(s.org.costPerKg)} /></label>
                <label className="field"><span>{t("Valuta", "Currency")}</span><input name="currency" maxLength={3} defaultValue={s.org.currency} /></label>
                <label className="field"><span>{t("kg CO₂e per kg svinn", "kg CO₂e per kg of waste")}</span><input name="emissionFactor" inputMode="decimal" defaultValue={dec(s.org.emissionFactor)} /><small>{t("Schablon – byt till er egen granskade faktor", "Rule of thumb – replace with your own audited factor")}</small></label>
                <label className="field"><span>{t("Tidszon", "Time zone")}</span><input name="timezone" defaultValue={s.org.timezone} /></label>
                <label className="field"><span>{t("Omhändertagande (standard)", "Destination (default)")}</span>
                  <select name="defaultDestination" defaultValue={s.org.defaultDestination}>{DESTINATIONS.map(x => <option key={x} value={x}>{DESTINATION_LABEL[x][locale]}</option>)}</select>
                </label>
              </div>
              <div className="dlg-foot"><Submit>{t("Spara", "Save")}</Submit></div>
            </form>
          </section>
        )}

        {admin && databaseKind() === "embedded" && (
          <div className="banner warn">{t("Appen kör på den inbyggda utvecklingsdatabasen (./.data). Sätt DATABASE_URL till en Postgres-databas i produktion.", "The app is running on the built-in development database (./.data). Set DATABASE_URL to a Postgres database in production.")}</div>
        )}

        {admin && s.org.isDemo && (
          <section className="card">
            <div className="card-head"><h2>{t("Börja på riktigt", "Start for real")}</h2></div>
            <p className="muted" style={{ marginBottom: 14 }}>{t("Raderar all demodata och alla demokonton och öppnar guiden där ni skapar ert eget konto. Det går inte att ångra.", "Deletes all demo data and demo accounts and opens the wizard where you create your own account. This cannot be undone.")}</p>
            <form action={wipeDemoAction}><ConfirmSubmit className="btn danger" message={t("Radera all demodata och börja om?", "Delete all demo data and start over?")}><Trash2 size={16} aria-hidden /> {t("Radera demon och börja på riktigt", "Delete the demo and start for real")}</ConfirmSubmit></form>
          </section>
        )}
      </div>
    </>
  );
}
