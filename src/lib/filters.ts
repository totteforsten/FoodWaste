import type { Session } from "./auth";

export const PERIODS = [7, 30, 90] as const;

export interface Filters { days: number; vesselId?: string; view: "simple" | "advanced" }

/** Reads ?days=&vessel=&view= and applies the user's vessel restriction. */
export function readFilters(s: Session, q: Record<string, string | string[] | undefined>): Filters {
  const n = Number(q.days);
  const vessel = typeof q.vessel === "string" && q.vessel ? q.vessel : undefined;
  return {
    days: (PERIODS as readonly number[]).includes(n) ? n : 30,
    vesselId: s.vesselScope ?? vessel,
    view: q.view === "advanced" ? "advanced" : "simple"
  };
}

export function rangeOf(s: Session, f: Filters) {
  const to = new Date();
  return { orgId: s.org.id, vesselId: f.vesselId, from: new Date(to.getTime() - f.days * 86400_000), to, tz: s.org.timezone };
}

export function hrefWith(path: string, f: Filters, patch: Omit<Partial<Filters>, "vesselId"> & { vesselId?: string | null }) {
  const next = { ...f, ...patch };
  const q = new URLSearchParams();
  if (next.days !== 30) q.set("days", String(next.days));
  if (next.vesselId) q.set("vessel", next.vesselId);
  if (next.view === "advanced") q.set("view", "advanced");
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}
