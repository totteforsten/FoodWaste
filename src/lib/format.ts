import type { Locale } from "./i18n";

const tag = (l: Locale) => (l === "sv" ? "sv-SE" : "en-GB");

export function num(v: number, locale: Locale, digits = 0) {
  return new Intl.NumberFormat(tag(locale), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
}
/** Weight with a sensible precision: 0,45 kg · 12,4 kg · 1 240 kg */
export function kg(v: number, locale: Locale) {
  return `${num(v, locale, v < 10 ? 2 : v < 100 ? 1 : 0)} kg`;
}
export function money(v: number, currency: string, locale: Locale) {
  return new Intl.NumberFormat(tag(locale), { style: "currency", currency, maximumFractionDigits: 0 }).format(v);
}
export function dateTime(d: Date, locale: Locale, timeZone: string) {
  return new Intl.DateTimeFormat(tag(locale), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone }).format(d);
}
export function time(d: Date, locale: Locale, timeZone: string) {
  return new Intl.DateTimeFormat(tag(locale), { hour: "2-digit", minute: "2-digit", timeZone }).format(d);
}
export function day(d: Date, locale: Locale, timeZone: string) {
  return new Intl.DateTimeFormat(tag(locale), { weekday: "short", day: "numeric", month: "short", timeZone }).format(d);
}
/** YYYY-MM-DD in the given time zone. */
export function isoDay(d: Date, timeZone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
/** Value for <input type="datetime-local"> in the given time zone. */
export function localInput(d: Date, timeZone: string) {
  const p = new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(d).reduce<Record<string, string>>((a, x) => ({ ...a, [x.type]: x.value }), {});
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
/** Parse a wall-clock "YYYY-MM-DDTHH:mm" in the given time zone to a Date. */
export function fromLocalInput(value: string, timeZone: string): Date {
  const guess = new Date(`${value}:00Z`);
  if (isNaN(guess.getTime())) return new Date(NaN);
  // Offset of the zone at that instant, applied once (good to the minute around DST edges).
  const shown = new Date(`${localInput(guess, timeZone)}:00Z`);
  return new Date(guess.getTime() - (shown.getTime() - guess.getTime()));
}
