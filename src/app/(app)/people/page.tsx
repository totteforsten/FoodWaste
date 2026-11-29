import { and, asc, eq } from "drizzle-orm";
import { KeyRound, Mail, Pencil, Plus } from "lucide-react";
import { requireRole, type Session } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { can, ROLES, type Role } from "@/lib/domain";
import { vesselsWithOutlets } from "@/lib/queries";
import { ROLE_HINT, ROLE_LABEL } from "@/lib/i18n";
import { Empty, PageHead } from "@/components/ui";
import { DialogButton, Submit } from "@/components/client";
import { saveUserAction } from "../../actions";

export const metadata = { title: "Användare" };
type User = typeof schema.users.$inferSelect;

function UserForm({ s, vessels, user }: { s: Session; vessels: Array<{ id: string; name: string }>; user?: User }) {
  const { t, locale } = s;
  const admin = can.admin(s.user.role);
  return (
    <form action={saveUserAction} className="stack">
      {user && <input type="hidden" name="id" value={user.id} />}
      <div className="form-grid">
        <label className="field"><span>{t("Namn", "Name")}</span><input name="name" required defaultValue={user?.name ?? ""} autoComplete="off" /></label>
        {admin && (
          <label className="field"><span>{t("Roll", "Role")}</span>
            <select name="role" defaultValue={user?.role ?? "crew"}>{ROLES.map(r => <option key={r} value={r}>{ROLE_LABEL[r][locale]} – {ROLE_HINT[r][locale]}</option>)}</select>
          </label>
        )}
        {admin && (
          <label className="field"><span>{t("Fartyg", "Vessel")}</span>
            <select name="vesselId" defaultValue={user?.vesselId ?? vessels[0]?.id ?? ""}>
              <option value="">{t("Hela flottan (admin/läsare)", "Whole fleet (admin/viewer)")}</option>
              {vessels.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </label>
        )}
        <label className="field"><span>{t("PIN-kod (4 siffror)", "PIN (4 digits)")}</span>
          <input name="pin" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" placeholder={user?.pinHash ? t("Oförändrad", "Unchanged") : "1234"} />
          <small>{t("För snabb inloggning på stationens surfplatta", "For quick sign-in on the station tablet")}</small>
        </label>
        <label className="field"><span>{t("E-post (valfritt för besättning)", "Email (optional for crew)")}</span><input name="email" type="email" defaultValue={user?.email ?? ""} autoComplete="off" /></label>
        <label className="field"><span>{t("Lösenord", "Password")}</span>
          <input name="password" type="password" minLength={8} autoComplete="new-password" placeholder={user?.passwordHash ? t("Oförändrat", "Unchanged") : t("Minst 8 tecken", "At least 8 characters")} />
        </label>
        {user && user.id !== s.user.id && (
          <label className="field"><span>{t("Status", "Status")}</span>
            <select name="active" defaultValue={user.active ? "on" : "off"}><option value="on">{t("Aktiv", "Active")}</option><option value="off">{t("Inaktiv – kan inte logga in", "Inactive – cannot sign in")}</option></select>
          </label>
        )}
      </div>
      <div className="dlg-foot"><Submit>{t("Spara", "Save")}</Submit></div>
    </form>
  );
}

export default async function PeoplePage() {
  const s = await requireRole(can.manage);
  const { t, locale } = s;
  const admin = can.admin(s.user.role);
  const d = await db();
  const [vessels, users] = await Promise.all([
    vesselsWithOutlets(s),
    d.select().from(schema.users).where(and(
      eq(schema.users.orgId, s.org.id),
      admin ? undefined : eq(schema.users.vesselId, s.vesselScope ?? "none"),
      admin ? undefined : eq(schema.users.role, "crew")
    )).orderBy(asc(schema.users.name))
  ]);
  const vesselName = new Map(vessels.map(v => [v.id, v.name]));
  const order: Role[] = ["admin", "manager", "crew", "viewer"];
  const sorted = [...users].sort((a, b) => order.indexOf(a.role as Role) - order.indexOf(b.role as Role));

  return (
    <>
      <PageHead title={admin ? t("Användare", "Users") : t("Besättning", "Crew")}
        sub={admin ? t("Vem som får göra vad. Besättning behöver bara ett namn och en PIN-kod.", "Who may do what. Crew only need a name and a PIN.") : t("Lägg till dem som ska registrera svinn på ditt fartyg. Namn och PIN-kod räcker.", "Add the people who register waste on your vessel. A name and a PIN is enough.")}>
        <DialogButton className="btn primary" title={t("Ny person", "New person")} label={<><Plus size={18} aria-hidden /> {t("Lägg till", "Add")}</>}>
          <UserForm s={s} vessels={vessels} />
        </DialogButton>
      </PageHead>
      <section className="card">
        {sorted.length === 0 ? <Empty title={t("Ingen besättning ännu", "No crew yet")}>{t("Lägg till den första med knappen ovan.", "Add the first one with the button above.")}</Empty> : (
          <div className="list">
            {sorted.map(u => (
              <div className="list-item" key={u.id} style={{ opacity: u.active ? 1 : 0.55 }}>
                <span className="avatar">{u.name.split(/\s+/).map(p => p[0]).slice(0, 2).join("").toUpperCase()}</span>
                <div className="grow">
                  <strong>{u.name}</strong> {!u.active && <span className="tag">{t("Inaktiv", "Inactive")}</span>}
                  <div className="small muted">{ROLE_LABEL[u.role as Role][locale]}{u.vesselId && <> · {vesselName.get(u.vesselId) ?? "–"}</>}{u.email && <> · {u.email}</>}</div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  {u.pinHash && <span className="tag blue"><KeyRound size={12} aria-hidden /> PIN</span>}
                  {u.passwordHash && <span className="tag"><Mail size={12} aria-hidden /> {t("Lösenord", "Password")}</span>}
                </div>
                <DialogButton className="icon-btn" title={u.name} label={<Pencil size={17} aria-label={t("Ändra", "Edit")} />}><UserForm s={s} vessels={vessels} user={u} /></DialogButton>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
