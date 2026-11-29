"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, PlusCircle, List, Ship, BarChart3, Users, Anchor, Package, Plug, Settings, User, Menu, type LucideIcon } from "lucide-react";
import type { NavItem } from "@/lib/nav";

const ICONS: Record<string, LucideIcon> = { home: Home, plus: PlusCircle, list: List, ship: Ship, chart: BarChart3, users: Users, anchor: Anchor, package: Package, plug: Plug, settings: Settings, user: User, menu: Menu };

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

export function SideNav({ items, groups }: { items: NavItem[]; groups: [string, string, string] }) {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      {[0, 1, 2].map(g => {
        const list = items.filter(i => i.group === g);
        if (!list.length) return null;
        return (
          <div key={g} className="nav">
            {items.length > 3 && <div className="nav-label">{groups[g]}</div>}
            {list.map(i => {
              const Icon = ICONS[i.icon];
              return (
                <Link key={i.href} href={i.href} aria-current={isActive(path, i.href) ? "page" : undefined}>
                  <Icon size={18} aria-hidden /> {i.label}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

export function TabBar({ items, moreLabel }: { items: NavItem[]; moreLabel: string }) {
  const path = usePathname();
  const overflow = items.length > 5;
  const shown = overflow ? items.slice(0, 4) : items;
  const moreActive = overflow && !shown.some(i => isActive(path, i.href));
  return (
    <nav className="tabbar" aria-label="Main">
      {shown.map(i => {
        const Icon = ICONS[i.icon];
        return (
          <Link key={i.href} href={i.href} aria-current={isActive(path, i.href) ? "page" : undefined}>
            <Icon size={22} aria-hidden /> <span>{i.label.split(" ")[0]}</span>
          </Link>
        );
      })}
      {overflow && (
        <Link href="/more" aria-current={moreActive ? "page" : undefined}>
          <Menu size={22} aria-hidden /> <span>{moreLabel}</span>
        </Link>
      )}
    </nav>
  );
}

export function NavIcon({ name, size = 20 }: { name: string; size?: number }) {
  const Icon = ICONS[name];
  return <Icon size={size} aria-hidden />;
}
