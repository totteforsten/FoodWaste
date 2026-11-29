import { redirect } from "next/navigation";
import { Sparkles } from "lucide-react";
import { isDatabaseConfigured } from "@/lib/db";
import { cookieLocale } from "@/lib/auth";
import { hasUsers } from "@/lib/seed";
import { makeT, OUTLET_LABEL } from "@/lib/i18n";
import { OUTLET_TYPES } from "@/lib/domain";
import { AuthBrand, LocaleSwitch } from "@/components/AuthBits";
import { Submit } from "@/components/client";
import { setupAction, setupDemoAction } from "../../actions";

export const metadata = { title: "Setup" };
const ERR: Record<string, [string, string]> = {
  missing: ["Fyll i alla fält.", "Fill in every field."],
  email: ["E-postadressen ser inte rätt ut.", "That email address does not look right."],
  password: ["Lösenordet måste vara minst 8 tecken.", "The password must be at least 8 characters."]
};

export default async function SetupPage({ searchParams }: { searchParams: { error?: string } }) {
  if (!isDatabaseConfigured()) redirect("/database");
  if (await hasUsers()) redirect("/login");
  const locale = cookieLocale();
  const t = makeT(locale);
  const err = searchParams.error ? ERR[searchParams.error] : null;
  const preset = ["galley", "buffet", "a_la_carte", "cafe", "bar", "crew_mess"];
  return (
    <div className="auth-card wide">
      <div className="between"><AuthBrand /><LocaleSwitch locale={locale} back="/setup" /></div>
      <div>
        <h1>{t("Välkommen ombord", "Welcome aboard")}</h1>
        <p className="muted">{t("Skapa ert konto på en minut. Ni lägger till fler fartyg och besättning efteråt.", "Create your account in a minute. You add more vessels and crew afterwards.")}</p>
      </div>
      {err && <div className="banner bad">{t(err[0], err[1])}</div>}
      <form action={setupAction} className="stack">
        <div className="form-grid">
          <label className="field"><span>{t("Rederi / organisation", "Company / organisation")}</span><input name="orgName" required autoComplete="organization" /></label>
          <label className="field"><span>{t("Ditt namn", "Your name")}</span><input name="adminName" required autoComplete="name" /></label>
          <label className="field"><span>{t("E-post", "Email")}</span><input name="email" type="email" required autoComplete="email" /></label>
          <label className="field"><span>{t("Lösenord", "Password")}</span><input name="password" type="password" required minLength={8} autoComplete="new-password" /><small>{t("Minst 8 tecken", "At least 8 characters")}</small></label>
        </div>
        <div className="form-grid">
          <label className="field"><span>{t("Första fartyget", "First vessel")}</span><input name="vesselName" required placeholder="M/S …" /></label>
          <label className="field"><span>{t("Från hamn", "From port")}</span><input name="routeFrom" placeholder="Göteborg" /></label>
          <label className="field"><span>{t("Till hamn", "To port")}</span><input name="routeTo" placeholder="Kiel" /></label>
        </div>
        <div>
          <div className="label" style={{ marginBottom: 8 }}>{t("Vad finns ombord?", "What is on board?")}</div>
          <div className="checks">
            {OUTLET_TYPES.map(o => (
              <label key={o}><input type="checkbox" name="outlets" value={o} defaultChecked={preset.includes(o)} />{OUTLET_LABEL[o][locale]}</label>
            ))}
          </div>
        </div>
        <Submit className="btn primary xl block">{t("Skapa konto och börja", "Create account and start")}</Submit>
      </form>
      <div className="divider">{t("eller", "or")}</div>
      <form action={setupDemoAction}>
        <Submit className="btn ghost block"><Sparkles size={18} aria-hidden /> {t("Utforska med demodata först", "Explore with demo data first")}</Submit>
      </form>
    </div>
  );
}
