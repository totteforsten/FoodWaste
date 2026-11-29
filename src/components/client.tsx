"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, AlertCircle, X, Loader2 } from "lucide-react";
import { makeT, type Locale } from "@/lib/i18n";

/** Submit button that shows progress while its form's server action runs. */
export function Submit({ children, className = "btn primary", disabled }: { children: ReactNode; className?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending || disabled}>
      {pending && <Loader2 size={16} className="spin" aria-hidden />}
      {children}
    </button>
  );
}

/** Submit button that asks before a destructive action. */
export function ConfirmSubmit({ children, message, className = "btn danger sm" }: { children: ReactNode; message: string; className?: string }) {
  return (
    <button type="submit" className={className} onClick={e => { if (!window.confirm(message)) e.preventDefault(); }}>
      {children}
    </button>
  );
}

/** A button that opens its children in a modal dialog. Forms inside close it on submit. */
export function DialogButton({ label, title, className = "btn ghost sm", children }: { label: ReactNode; title: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current?.showModal()}>{label}</button>
      <dialog ref={ref} className="dlg" onClick={e => { if (e.target === ref.current) ref.current?.close(); }} onSubmit={() => setTimeout(() => ref.current?.close(), 0)}>
        <div className="dlg-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={() => ref.current?.close()}><X size={20} /></button>
        </div>
        <div className="dlg-body">{children}</div>
      </dialog>
    </>
  );
}

const MESSAGES: Record<string, [string, string]> = {
  "1": ["Sparat", "Saved"],
  deleted: ["Borttaget", "Deleted"],
  delivered: ["Testet levererades", "Test delivered"],
  missing: ["Fyll i alla obligatoriska fält", "Fill in all required fields"],
  invalid: ["Fel uppgifter – försök igen", "Incorrect details – try again"],
  locked: ["För många försök. Vänta fem minuter.", "Too many attempts. Wait five minutes."],
  email: ["E-postadressen ser inte rätt ut", "That email address does not look right"],
  password: ["Lösenordet måste vara minst 8 tecken", "The password must be at least 8 characters"],
  pin: ["PIN-koden ska vara 4 siffror", "The PIN must be 4 digits"],
  vessel: ["Välj ett fartyg för den här rollen", "Choose a vessel for this role"],
  credentials: ["Ange e-post och lösenord, eller en PIN-kod", "Enter an email and password, or a PIN"],
  duplicate: ["Finns redan – välj ett annat värde", "Already exists – choose another value"],
  last_admin: ["Det måste finnas minst en aktiv administratör", "At least one active administrator is required"],
  forbidden: ["Det har du inte behörighet till", "You do not have permission to do that"],
  url: ["Adressen måste vara en publik https-adress", "The address must be a public https URL"],
  delivery: ["Mottagaren svarade inte med 2xx", "The receiver did not answer with 2xx"]
};

/** Shows the result of a server action (?ok= / ?error=) as a toast and tidies the URL. */
export function Flash({ locale }: { locale: Locale }) {
  const params = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const ok = params.get("ok"), error = params.get("error");

  useEffect(() => {
    const code = error ?? ok;
    if (!code) return;
    const m = MESSAGES[code] ?? (error ? ["Något gick fel", "Something went wrong"] : MESSAGES["1"]);
    setToast({ text: makeT(locale)(m[0], m[1]), bad: !!error });
    const next = new URLSearchParams(params.toString());
    next.delete("ok"); next.delete("error");
    router.replace(next.size ? `${path}?${next}` : path, { scroll: false });
    const timer = setTimeout(() => setToast(null), error ? 6000 : 2600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, error]);

  if (!toast) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      <div className={`toast ${toast.bad ? "bad" : "good"}`}>
        {toast.bad ? <AlertCircle size={20} /> : <CheckCircle2 size={20} />} {toast.text}
      </div>
    </div>
  );
}

/** Registers the service worker that keeps the app usable on a flaky ship network. */
export function ServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
