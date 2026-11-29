import "server-only";
import { createHmac } from "crypto";
import { and, eq } from "drizzle-orm";
import { db, schema } from "./db";
import type { WebhookEvent } from "./domain";

/** Rejects URLs that point at this machine or a private network. */
export function isSafeWebhookUrl(raw: string) {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return false;
  if (/^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(h)) return false;
  if (h.startsWith("[")) return false;
  return true;
}

export function sign(secret: string, body: string) {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
}

export async function deliver(hook: { id: string; url: string; secret: string }, event: WebhookEvent | "ping", orgId: string, data: unknown) {
  const body = JSON.stringify({ id: crypto.randomUUID(), event, orgId, createdAt: new Date().toISOString(), data });
  let status = 0;
  try {
    const res = await fetch(hook.url, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json", "X-FerryWaste-Event": event, "X-FerryWaste-Signature": sign(hook.secret, body) },
      body,
      signal: AbortSignal.timeout(4000)
    });
    status = res.status;
  } catch { status = 0; }
  const d = await db();
  await d.update(schema.webhooks).set({ lastStatus: status, lastDeliveryAt: new Date() }).where(eq(schema.webhooks.id, hook.id));
  return status;
}

/** Sends an event to every active subscriber. Never throws. */
export async function dispatch(orgId: string, event: WebhookEvent, data: unknown) {
  try {
    const d = await db();
    const hooks = await d.select().from(schema.webhooks).where(and(eq(schema.webhooks.orgId, orgId), eq(schema.webhooks.active, true)));
    const targets = hooks.filter(h => h.events.split(",").includes(event));
    if (targets.length) await Promise.allSettled(targets.map(h => deliver(h, event, orgId, data)));
  } catch { /* delivery problems must not break the request */ }
}
