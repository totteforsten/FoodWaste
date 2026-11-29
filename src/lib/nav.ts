import { can, type Role } from "./domain";
import type { T } from "./i18n";

export interface NavItem { href: string; label: string; icon: string; group: 0 | 1 | 2 }

/** Navigation per role. The first four entries become the mobile tab bar. */
export function navFor(role: Role, t: T): NavItem[] {
  const items: NavItem[] = [];
  const add = (href: string, label: string, icon: string, group: 0 | 1 | 2 = 0) => items.push({ href, label, icon, group });
  if (role === "crew") {
    add("/register", t("Registrera", "Register"), "plus");
    add("/", t("Idag", "Today"), "home");
    add("/settings", t("Mitt konto", "My account"), "user");
    return items;
  }
  add("/", t("Översikt", "Overview"), "home");
  if (can.write(role)) add("/register", t("Registrera", "Register"), "plus");
  add("/entries", t("Registreringar", "Entries"), "list");
  add("/voyages", t("Turer & gäster", "Voyages & guests"), "ship");
  add("/reports", t("Rapporter", "Reports"), "chart", 1);
  if (can.manage(role)) {
    add("/people", role === "admin" ? t("Användare", "Users") : t("Besättning", "Crew"), "users", 2);
    add("/fleet", role === "admin" ? t("Fartyg", "Vessels") : t("Serveringsställen", "Outlets"), "anchor", 2);
  }
  if (can.admin(role)) {
    add("/products", t("Produkter & kärl", "Products & containers"), "package", 2);
    add("/integrations", t("Integrationer", "Integrations"), "plug", 2);
  }
  add("/settings", t("Inställningar", "Settings"), "settings", 2);
  return items;
}
