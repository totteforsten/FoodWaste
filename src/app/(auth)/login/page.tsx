import { redirect } from "next/navigation";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db, isDatabaseConfigured, schema } from "@/lib/db";
import { cookieLocale, getDevice, getSession } from "@/lib/auth";
import { getDemoOrg, hasUsers } from "@/lib/seed";
import { makeT, ROLE_LABEL } from "@/lib/i18n";
import type { Role } from "@/lib/domain";
import { AuthBrand, LocaleSwitch } from "@/components/AuthBits";
import { Submit } from "@/components/client";
import { PinLogin } from "@/components/PinLogin";
import { demoLoginAction, loginAction } from "../../actions";

export const metadata = { title: "Logga in" };

export default async function LoginPage({ searchParams }: { searchParams: { error?: string; email?: string } }) {
  if (!isDatabaseConfigured()) redirect("/database");
  if (!(await hasUsers())) redirect("/setup");
  if (await getSession()) redirect("/");
  const locale = cookieLocale();
  const t = makeT(locale);
  const d = await db();
  const device = await getDevice();
  const people = device
    ? await d.select({ id: schema.users.id, name: schema.users.name }).from(schema.users)
      .where(and(eq(schema.users.vesselId, device.vesselId), eq(schema.users.active, true), isNotNull(schema.users.pinHash)))
      .orderBy(asc(schema.users.name))
    : [];
  const demo = await getDemoOrg();
  const demoUsers = demo ? await d.select({ id: schema.users.id, name: schema.users.name, role: schema.users.role }).from(schema.users).where(eq(schema.users.orgId, demo.id)).orderBy(asc(schema.users.createdAt)) : [];
  const demoPick = (["admin", "manager", "crew", "viewer"] as Role[]).map(r => demoUsers.find(u => u.role === r)).filter(Boolean) as typeof demoUsers;
  const error = searchParams.error === "locked"
    ? t("För många försök. Vänta fem minuter och försök igen.", "Too many attempts. Wait five minutes and try again.")
    : searchParams.error ? t("Fel e-post eller lösenord.", "Wrong email or password.") : null;
  const showEmailFirst = !people.length || searchParams.email === "1" || !!error;

  const emailForm = (
    <form action={loginAction} className="stack">
      {error && <div className="banner bad" role="alert">{error}</div>}
      <label className="field"><span>{t("E-post", "Email")}</span><input name="email" type="email" required autoComplete="username" autoFocus={showEmailFirst} /></label>
      <label className="field"><span>{t("Lösenord", "Password")}</span><input name="password" type="password" required autoComplete="current-password" /></label>
      <Submit className="btn primary xl block">{t("Logga in", "Sign in")}</Submit>
    </form>
  );

  return (
    <div className="auth-card">
      <div className="between"><AuthBrand /><LocaleSwitch locale={locale} back="/login" /></div>
      {people.length > 0 && !showEmailFirst ? (
        <>
          <div>
            <h1>{t("Vem registrerar?", "Who is registering?")}</h1>
            <p className="muted">{device!.vesselName} · {device!.label}</p>
          </div>
          <PinLogin people={people} locale={locale} />
          <a href="/login?email=1" className="small" style={{ textAlign: "center" }}>{t("Logga in med e-post i stället", "Sign in with email instead")}</a>
        </>
      ) : (
        <>
          <div>
            <h1>{t("Logga in", "Sign in")}</h1>
            <p className="muted">{t("Matsvinn ombord – registrera, följ upp, minska.", "Food waste on board – register, follow up, reduce.")}</p>
          </div>
          {emailForm}
          {people.length > 0 && <a href="/login" className="small" style={{ textAlign: "center" }}>{t("Tillbaka till PIN-inloggning", "Back to PIN sign-in")}</a>}
        </>
      )}
      {demoPick.length > 0 && (
        <>
          <div className="divider">{t("Demo – prova en roll", "Demo – try a role")}</div>
          <div className="stack-sm">
            {demoPick.map(u => (
              <form action={demoLoginAction} key={u.id}>
                <input type="hidden" name="userId" value={u.id} />
                <button className="btn ghost block" style={{ justifyContent: "space-between" }}>
                  <span>{ROLE_LABEL[u.role as Role][locale]}</span><span className="muted small">{u.name}</span>
                </button>
              </form>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
