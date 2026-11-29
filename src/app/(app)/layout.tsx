import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut, Repeat } from "lucide-react";
import { getDevice, requireSession } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import { navFor } from "@/lib/nav";
import { ROLE_LABEL } from "@/lib/i18n";
import { SideNav, TabBar } from "@/components/Nav";
import { Flash } from "@/components/client";
import { OfflineSync } from "@/components/Offline";
import { BrandMark } from "@/components/Brand";
import { logoutAction } from "../actions";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isDatabaseConfigured()) redirect("/database");
  const s = await requireSession();
  const { t } = s;
  const items = navFor(s.user.role, t);
  const device = await getDevice();
  let vesselName: string | null = null;
  if (s.user.vesselId) {
    const d = await db();
    vesselName = (await d.select({ name: schema.vessels.name }).from(schema.vessels).where(eq(schema.vessels.id, s.user.vesselId)).limit(1))[0]?.name ?? null;
  }
  const where = vesselName ?? s.org.name;
  const brand = (
    <Link href="/" className="brand">
      <span className="brand-mark"><BrandMark /></span>
      <span>Ferry<em>Waste</em></span>
    </Link>
  );

  return (
    <div className="shell">
      <aside className="side">
        {brand}
        <SideNav items={items} groups={[t("Dagligt", "Daily"), t("Uppföljning", "Follow-up"), t("Administration", "Administration")]} />
        <div className="side-user">
          <div>
            <strong>{s.user.name}</strong>
            <span>{ROLE_LABEL[s.user.role][s.locale]} · {where}</span>
          </div>
          <form action={logoutAction}>
            <button type="submit">
              {device ? <Repeat size={16} aria-hidden /> : <LogOut size={16} aria-hidden />}
              {device ? t("Byt användare", "Switch user") : t("Logga ut", "Sign out")}
            </button>
          </form>
        </div>
      </aside>
      <div>
        <div className="topbar">
          {brand}
          <div className="topbar-user">{s.user.name}<br />{where}</div>
        </div>
        <main className="main">
          {s.org.isDemo && (
            <div className="banner info no-print" style={{ marginBottom: 18 }}>
              <div>{t("Du tittar på demodata. Under Inställningar kan en administratör radera demon och börja på riktigt.", "You are looking at demo data. An administrator can remove the demo and start for real under Settings.")}</div>
            </div>
          )}
          {children}
        </main>
      </div>
      <TabBar items={items} moreLabel={t("Mer", "More")} />
      <Suspense><Flash locale={s.locale} /></Suspense>
      <OfflineSync locale={s.locale} />
    </div>
  );
}
