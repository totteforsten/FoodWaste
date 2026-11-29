"use client";

import { useFormState } from "react-dom";
import { Copy } from "lucide-react";
import { createApiKeyAction, type KeyState } from "@/app/actions";
import { makeT, type Locale } from "@/lib/i18n";
import { Submit } from "./client";

export function ApiKeyForm({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  const [state, action] = useFormState<KeyState, FormData>(createApiKeyAction, {});
  return (
    <div className="stack">
      {state.key && (
        <div className="banner good" role="status">
          <div className="grow">
            <strong>{t("Kopiera nyckeln nu – den visas bara en gång.", "Copy the key now – it is shown only once.")}</strong>
            <div className="row" style={{ marginTop: 8 }}>
              <code style={{ wordBreak: "break-all", background: "#fff", padding: "6px 10px" }}>{state.key}</code>
              <button type="button" className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(state.key!)}><Copy size={15} aria-hidden /> {t("Kopiera", "Copy")}</button>
            </div>
          </div>
        </div>
      )}
      <form action={action} className="form-grid" style={{ alignItems: "end" }}>
        <label className="field"><span>{t("Namn på integrationen", "Integration name")}</span><input name="label" required placeholder={t("t.ex. Kassasystem", "e.g. POS system")} /></label>
        <label className="check" style={{ minHeight: 44 }}><input type="checkbox" name="canWrite" /> {t("Får skriva data (inte bara läsa)", "May write data (not only read)")}</label>
        <Submit>{t("Skapa nyckel", "Create key")}</Submit>
      </form>
    </div>
  );
}
