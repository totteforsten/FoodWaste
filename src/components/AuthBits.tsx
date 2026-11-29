import { BrandMark } from "./Brand";
import { setLocaleAction } from "@/app/actions";
import type { Locale } from "@/lib/i18n";

export function AuthBrand() {
  return (
    <div className="auth-brand">
      <span className="brand-mark" style={{ background: "var(--navy)" }}><BrandMark /></span>
      <span>Ferry<em>Waste</em></span>
    </div>
  );
}

export function LocaleSwitch({ locale, back }: { locale: Locale; back: string }) {
  return (
    <form action={setLocaleAction} className="seg" aria-label="Language">
      <input type="hidden" name="back" value={back} />
      <button name="locale" value="sv" aria-pressed={locale === "sv"}>Svenska</button>
      <button name="locale" value="en" aria-pressed={locale === "en"}>English</button>
    </form>
  );
}
