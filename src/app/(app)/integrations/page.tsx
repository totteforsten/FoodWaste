import { headers } from "next/headers";
import { asc, desc, eq } from "drizzle-orm";
import { Send, Trash2 } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { can, WEBHOOK_EVENTS } from "@/lib/domain";
import { vesselsWithOutlets } from "@/lib/queries";
import { dateTime } from "@/lib/format";
import { Empty, PageHead } from "@/components/ui";
import { ConfirmSubmit, Submit } from "@/components/client";
import { ApiKeyForm } from "@/components/ApiKeyForm";
import { createWebhookAction, deleteWebhookAction, revokeApiKeyAction, testWebhookAction } from "../../actions";

export const metadata = { title: "Integrationer" };

export default async function IntegrationsPage() {
  const s = await requireRole(can.admin);
  const { t, locale } = s;
  const d = await db();
  const [keys, hooks, vessels] = await Promise.all([
    d.select().from(schema.apiKeys).where(eq(schema.apiKeys.orgId, s.org.id)).orderBy(desc(schema.apiKeys.createdAt)),
    d.select().from(schema.webhooks).where(eq(schema.webhooks.orgId, s.org.id)).orderBy(asc(schema.webhooks.createdAt)),
    vesselsWithOutlets(s)
  ]);
  const h = headers();
  const base = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const outlet = vessels[0]?.outlets[0];
  const eventLabel: Record<string, string> = {
    "waste.created": t("Svinn registrerat", "Waste registered"), "waste.deleted": t("Registrering borttagen", "Entry removed"),
    "voyage.updated": t("Tur skapad eller ändrad", "Voyage created or changed"), "summary.daily": t("Daglig sammanfattning", "Daily summary")
  };

  return (
    <>
      <PageHead title={t("Integrationer", "Integrations")} sub={t("Koppla kassa, bokning, vågar och BI. Allt i appen finns också i API:et.", "Connect POS, booking, scales and BI. Everything in the app is also in the API.")}>
        <a className="btn ghost" href="/api/v1/openapi.json" target="_blank">OpenAPI</a>
      </PageHead>
      <div className="stack">
        <section className="card">
          <div className="card-head"><h2>{t("API-nycklar", "API keys")}</h2><p>{t("En nyckel per system. Dra in den när den inte behövs.", "One key per system. Revoke it when it is no longer needed.")}</p></div>
          <ApiKeyForm locale={locale} />
          {keys.length > 0 && (
            <div className="list" style={{ marginTop: 16 }}>
              {keys.map(k => (
                <div className="list-item" key={k.id} style={{ opacity: k.revokedAt ? 0.5 : 1 }}>
                  <div className="grow">
                    <strong>{k.label}</strong> <span className={`tag ${k.canWrite ? "warn" : "blue"}`}>{k.canWrite ? t("Läsa & skriva", "Read & write") : t("Endast läsa", "Read only")}</span> {k.revokedAt && <span className="tag bad">{t("Indragen", "Revoked")}</span>}
                    <div className="small muted"><code>{k.prefix}…</code> · {k.lastUsedAt ? t("senast använd {d}", "last used {d}", { d: dateTime(k.lastUsedAt, locale, s.org.timezone) }) : t("aldrig använd", "never used")}</div>
                  </div>
                  {!k.revokedAt && <form action={revokeApiKeyAction}><input type="hidden" name="id" value={k.id} /><ConfirmSubmit message={t("Dra in nyckeln? System som använder den slutar fungera.", "Revoke the key? Systems using it will stop working.")}>{t("Dra in", "Revoke")}</ConfirmSubmit></form>}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h2>Webhooks</h2><p>{t("Vi skickar händelser till er adress, signerade med HMAC-SHA256.", "We send events to your address, signed with HMAC-SHA256.")}</p></div>
          <form action={createWebhookAction} className="stack">
            <label className="field"><span>{t("Adress (https)", "Address (https)")}</span><input name="url" type="url" required placeholder="https://example.com/hooks/ferrywaste" /></label>
            <div className="checks">{WEBHOOK_EVENTS.map(e => <label key={e}><input type="checkbox" name="events" value={e} defaultChecked={e === "waste.created"} />{eventLabel[e]}</label>)}</div>
            <div><Submit>{t("Lägg till webhook", "Add webhook")}</Submit></div>
          </form>
          {hooks.length === 0 ? <Empty title={t("Inga webhooks ännu", "No webhooks yet")} /> : (
            <div className="list" style={{ marginTop: 16 }}>
              {hooks.map(k => (
                <div className="list-item" key={k.id}>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <strong style={{ wordBreak: "break-all" }}>{k.url}</strong>
                    <div className="small muted">{k.events.split(",").map(e => eventLabel[e]).join(", ")}</div>
                    <div className="small muted">{t("Hemlighet", "Secret")}: <code>{k.secret}</code>{k.lastDeliveryAt && <> · {t("senaste svar", "last response")}: <span className={`tag ${k.lastStatus && k.lastStatus < 300 ? "good" : "bad"}`}>{k.lastStatus || t("inget svar", "no answer")}</span></>}</div>
                  </div>
                  <form action={testWebhookAction}><input type="hidden" name="id" value={k.id} /><Submit className="btn ghost sm"><Send size={14} aria-hidden /> {t("Testa", "Test")}</Submit></form>
                  <form action={deleteWebhookAction}><input type="hidden" name="id" value={k.id} /><ConfirmSubmit className="icon-btn" message={t("Ta bort webhooken?", "Remove the webhook?")}><Trash2 size={17} aria-label={t("Ta bort", "Remove")} /></ConfirmSubmit></form>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h2>{t("Kom igång med API:et", "Getting started with the API")}</h2></div>
          <div className="stack">
            <div>
              <p className="label" style={{ marginBottom: 6 }}>{t("Registrera svinn, t.ex. från en uppkopplad våg", "Register waste, e.g. from a connected scale")}</p>
              <pre className="code">{`curl -X POST ${base}/api/v1/waste \\
  -H "X-API-Key: fw_..." -H "Content-Type: application/json" \\
  -d '{"outletId":"${outlet?.id ?? "<outletId>"}","category":"buffet","quantity":4.2,"unit":"kg","clientId":"scale-7-000123"}'`}</pre>
            </div>
            <div>
              <p className="label" style={{ marginBottom: 6 }}>{t("Skicka in turer och gästantal från boknings- eller kassasystemet", "Send voyages and guest counts from the booking or POS system")}</p>
              <pre className="code">{`curl -X POST ${base}/api/v1/voyages \\
  -H "X-API-Key: fw_..." -H "Content-Type: application/json" \\
  -d '{"vesselId":"${vessels[0]?.id ?? "<vesselId>"}","reference":"GER-1042","departurePort":"Göteborg","arrivalPort":"Kiel","departureAt":"2026-12-01T18:45:00+01:00","pax":870,"covers":512}'`}</pre>
              <p className="small muted" style={{ marginTop: 6 }}>{t("Samma turnummer igen uppdaterar turen – skicka gärna gästantalet när turen är klar.", "Sending the same voyage number again updates the voyage – send the guest count when the voyage is finished.")}</p>
            </div>
            <div>
              <p className="label" style={{ marginBottom: 6 }}>{t("Hämta nyckeltal till BI", "Fetch KPIs for BI")}</p>
              <pre className="code">{`curl "${base}/api/v1/kpis?days=30" -H "X-API-Key: fw_..."`}</pre>
            </div>
            <div className="table-wrap"><table className="t">
              <thead><tr><th>{t("Metod", "Method")}</th><th>{t("Adress", "Path")}</th><th>{t("Gör", "Does")}</th></tr></thead>
              <tbody>
                {[
                  ["GET", "/api/v1/vessels", t("Fartyg och serveringsställen med id:n", "Vessels and outlets with ids")],
                  ["GET · POST", "/api/v1/waste", t("Lista / registrera svinn", "List / register waste")],
                  ["DELETE", "/api/v1/waste/{id}", t("Ta bort en registrering", "Remove an entry")],
                  ["GET · POST", "/api/v1/voyages", t("Lista / skapa eller uppdatera turer", "List / create or update voyages")],
                  ["GET", "/api/v1/products", t("Produkter", "Products")],
                  ["GET", "/api/v1/kpis", t("Nyckeltal, trend och fördelningar", "KPIs, trend and breakdowns")],
                  ["GET", "/api/v1/exports/{entries|flw|marpol|finance}", t("CSV-exporter", "CSV exports")]
                ].map(r => <tr key={r[1]}><td className="nowrap"><span className="tag blue">{r[0]}</span></td><td><code>{r[1]}</code></td><td>{r[2]}</td></tr>)}
              </tbody>
            </table></div>
          </div>
        </section>
      </div>
    </>
  );
}
