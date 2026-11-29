"use client";

import { useState, useTransition } from "react";
import { ArrowLeft, Delete } from "lucide-react";
import { pinLoginAction } from "@/app/actions";
import { makeT, type Locale } from "@/lib/i18n";

const initials = (name: string) => name.split(/\s+/).map(p => p[0]).slice(0, 2).join("").toUpperCase();

/** Shared-tablet sign-in: tap your name, enter four digits. */
export function PinLogin({ people, locale }: { people: Array<{ id: string; name: string }>; locale: Locale }) {
  const t = makeT(locale);
  const [who, setWho] = useState<{ id: string; name: string } | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function press(digit: string) {
    if (pending || pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setError(null);
    if (next.length === 4 && who) {
      start(async () => {
        const r = await pinLoginAction(who.id, next);
        if (r.ok) { window.location.assign("/register"); return; }
        setPin("");
        setError(r.reason === "locked" ? t("För många försök. Vänta fem minuter.", "Too many attempts. Wait five minutes.") : t("Fel PIN-kod. Försök igen.", "Wrong PIN. Try again."));
      });
    }
  }

  if (!who) {
    return (
      <div className="people">
        {people.map(p => (
          <button key={p.id} type="button" className="person" onClick={() => { setWho(p); setPin(""); setError(null); }}>
            <span className="avatar">{initials(p.name)}</span>{p.name}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="stack">
      <div className="row">
        <button type="button" className="icon-btn" onClick={() => setWho(null)} aria-label={t("Tillbaka", "Back")}><ArrowLeft size={20} /></button>
        <span className="avatar">{initials(who.name)}</span>
        <div><strong>{who.name}</strong><div className="small muted">{t("Ange din PIN-kod", "Enter your PIN")}</div></div>
      </div>
      <div className="pin-dots" aria-label={`${pin.length}/4`}>{[0, 1, 2, 3].map(i => <i key={i} className={i < pin.length ? "on" : ""} />)}</div>
      {error && <div className="banner bad" role="alert">{error}</div>}
      <div className="pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(n => <button key={n} type="button" onClick={() => press(n)}>{n}</button>)}
        <span />
        <button type="button" onClick={() => press("0")}>0</button>
        <button type="button" onClick={() => setPin(pin.slice(0, -1))} aria-label={t("Radera", "Delete")}><Delete size={24} /></button>
      </div>
    </div>
  );
}
