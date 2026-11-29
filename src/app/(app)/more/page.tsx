import Link from "next/link";
import { ChevronRight, LogOut } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { navFor } from "@/lib/nav";
import { NavIcon } from "@/components/Nav";
import { PageHead } from "@/components/ui";
import { logoutAction } from "../../actions";

export default async function MorePage() {
  const s = await requireSession();
  const { t } = s;
  return (
    <>
      <PageHead title={t("Mer", "More")} />
      <div className="card">
        <div className="list">
          {navFor(s.user.role, t).map(i => (
            <Link key={i.href} href={i.href} className="list-item" style={{ color: "inherit" }}>
              <span className="dot"><NavIcon name={i.icon} /></span>
              <strong className="grow">{i.label}</strong>
              <ChevronRight size={18} className="muted" aria-hidden />
            </Link>
          ))}
        </div>
      </div>
      <form action={logoutAction} style={{ marginTop: 16 }}>
        <button className="btn ghost block"><LogOut size={18} aria-hidden /> {t("Logga ut", "Sign out")}</button>
      </form>
    </>
  );
}
