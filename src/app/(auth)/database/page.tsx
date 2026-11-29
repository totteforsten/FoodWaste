import { redirect } from "next/navigation";
import { Database } from "lucide-react";
import { isDatabaseConfigured } from "@/lib/db";
import { cookieLocale } from "@/lib/auth";
import { makeT } from "@/lib/i18n";
import { AuthBrand, LocaleSwitch } from "@/components/AuthBits";

export const metadata = { title: "Database" };

export default function DatabasePage() {
  if (isDatabaseConfigured()) redirect("/");
  const locale = cookieLocale();
  const t = makeT(locale);
  return (
    <div className="auth-card wide">
      <AuthBrand />
      <div className="banner warn"><Database size={20} aria-hidden /><div><strong>{t("Ingen databas är kopplad ännu", "No database is connected yet")}</strong><br />{t("Appen behöver en Postgres-databas. Det tar ungefär två minuter.", "The app needs a Postgres database. It takes about two minutes.")}</div></div>
      <ol className="steps">
        <li>{t("Öppna projektet i Vercel och gå till fliken Storage.", "Open the project in Vercel and go to the Storage tab.")}</li>
        <li>{t("Välj Create Database → Neon (Postgres) och en region i EU.", "Choose Create Database → Neon (Postgres) and an EU region.")}</li>
        <li>{t("Koppla databasen till projektet. Variabeln DATABASE_URL skapas automatiskt.", "Connect the database to the project. The DATABASE_URL variable is created automatically.")}</li>
        <li>{t("Gör en ny deploy (Deployments → Redeploy) och ladda om den här sidan.", "Redeploy (Deployments → Redeploy) and reload this page.")}</li>
      </ol>
      <p className="small muted">{t("Tabellerna skapas automatiskt första gången appen startar. Vilken Postgres som helst fungerar – sätt bara DATABASE_URL.", "Tables are created automatically the first time the app starts. Any Postgres works – just set DATABASE_URL.")}</p>
      <div className="auth-foot"><span /><LocaleSwitch locale={locale} back="/database" /></div>
    </div>
  );
}
