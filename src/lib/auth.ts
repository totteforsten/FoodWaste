import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from "crypto";
import { promisify } from "util";
import { and, eq, gt, lt } from "drizzle-orm";
import { db, schema } from "./db";
import { can, type Role } from "./domain";
import { DEFAULT_LOCALE, makeT, type Locale } from "./i18n";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const SESSION_COOKIE = "fw_session";
export const DEVICE_COOKIE = "fw_device";
export const LOCALE_COOKIE = "fw_locale";
const DAY = 86400_000;
const MAX_ATTEMPTS = 5;
const LOCK_MS = 5 * 60_000;

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

export async function hashSecret(secret: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(secret, salt, 32);
  return `s1$${salt.toString("base64")}$${hash.toString("base64")}`;
}
export async function verifySecret(secret: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [v, salt, hash] = stored.split("$");
  if (v !== "s1" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await scrypt(secret, Buffer.from(salt, "base64"), expected.length);
  return timingSafeEqual(expected, actual);
}

const cookieOpts = (maxAgeMs: number) => ({
  httpOnly: true, sameSite: "lax" as const, path: "/",
  secure: process.env.NODE_ENV === "production", maxAge: Math.floor(maxAgeMs / 1000)
});

export async function startSession(userId: string, via: "password" | "pin" | "demo") {
  const d = await db();
  const token = randomToken();
  const ttl = via === "pin" ? DAY / 2 : 30 * DAY;
  await d.insert(schema.sessions).values({ id: sha256(token), userId, via, expiresAt: new Date(Date.now() + ttl) });
  cookies().set(SESSION_COOKIE, token, cookieOpts(ttl));
}

export async function endSession() {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (token) {
    const d = await db();
    await d.delete(schema.sessions).where(eq(schema.sessions.id, sha256(token)));
  }
  cookies().delete(SESSION_COOKIE);
}

export type LoginResult = { ok: true } | { ok: false; reason: "invalid" | "locked" };

/** Checks a password or PIN with a per-user lockout after repeated failures. */
async function attempt(user: typeof schema.users.$inferSelect | undefined, secret: string, kind: "password" | "pin"): Promise<LoginResult> {
  if (!user || !user.active) {
    await hashSecret(secret); // keep timing similar for unknown users
    return { ok: false, reason: "invalid" };
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) return { ok: false, reason: "locked" };
  const d = await db();
  const good = await verifySecret(secret, kind === "pin" ? user.pinHash : user.passwordHash);
  if (!good) {
    const fails = user.failedAttempts + 1;
    await d.update(schema.users).set(fails >= MAX_ATTEMPTS
      ? { failedAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MS) }
      : { failedAttempts: fails }).where(eq(schema.users.id, user.id));
    return { ok: false, reason: fails >= MAX_ATTEMPTS ? "locked" : "invalid" };
  }
  if (user.failedAttempts || user.lockedUntil) {
    await d.update(schema.users).set({ failedAttempts: 0, lockedUntil: null }).where(eq(schema.users.id, user.id));
  }
  await startSession(user.id, kind);
  return { ok: true };
}

export async function loginWithPassword(email: string, password: string) {
  const d = await db();
  const [user] = await d.select().from(schema.users).where(eq(schema.users.email, email.trim().toLowerCase())).limit(1);
  return attempt(user, password, "password");
}

/** PIN login is only possible on a device that a manager has registered as a station. */
export async function loginWithPin(userId: string, pin: string) {
  const device = await getDevice();
  if (!device) return { ok: false as const, reason: "invalid" as const };
  const d = await db();
  const [user] = await d.select().from(schema.users)
    .where(and(eq(schema.users.id, userId), eq(schema.users.vesselId, device.vesselId))).limit(1);
  return attempt(user, pin, "pin");
}

export const getDevice = cache(async () => {
  const token = cookies().get(DEVICE_COOKIE)?.value;
  if (!token) return null;
  const d = await db();
  const [row] = await d.select({
    id: schema.devices.id, orgId: schema.devices.orgId, vesselId: schema.devices.vesselId,
    label: schema.devices.label, vesselName: schema.vessels.name
  }).from(schema.devices).innerJoin(schema.vessels, eq(schema.vessels.id, schema.devices.vesselId))
    .where(eq(schema.devices.id, sha256(token))).limit(1);
  return row ?? null;
});

export async function registerDevice(orgId: string, vesselId: string, label: string) {
  const d = await db();
  const token = randomToken();
  await d.insert(schema.devices).values({ id: sha256(token), orgId, vesselId, label });
  cookies().set(DEVICE_COOKIE, token, cookieOpts(365 * DAY));
}

export const getSession = cache(async () => {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const d = await db();
  const [row] = await d.select({ user: schema.users, org: schema.orgs, via: schema.sessions.via })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .innerJoin(schema.orgs, eq(schema.orgs.id, schema.users.orgId))
    .where(and(eq(schema.sessions.id, sha256(token)), gt(schema.sessions.expiresAt, new Date()))).limit(1);
  if (!row || !row.user.active) return null;
  const role = row.user.role as Role;
  const locale = (row.user.locale === "en" ? "en" : "sv") as Locale;
  return {
    user: { id: row.user.id, name: row.user.name, email: row.user.email, role, vesselId: row.user.vesselId, hasPin: !!row.user.pinHash, hasPassword: !!row.user.passwordHash },
    org: row.org,
    via: row.via,
    locale,
    t: makeT(locale),
    /** Vessel the user is restricted to; undefined means the whole fleet. */
    vesselScope: can.seeFleet(role) ? undefined : (row.user.vesselId ?? "none")
  };
});
export type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** For pages: sends the user home when their role may not see the page. */
export async function requireRole(check: (r: Role) => boolean): Promise<Session> {
  const s = await requireSession();
  if (!check(s.user.role)) redirect("/");
  return s;
}

export function cookieLocale(): Locale {
  const v = cookies().get(LOCALE_COOKIE)?.value;
  return v === "en" || v === "sv" ? v : DEFAULT_LOCALE;
}

export async function purgeExpiredSessions() {
  const d = await db();
  await d.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
}
