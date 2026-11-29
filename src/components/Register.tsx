"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Camera, Check, CheckCircle2, CloudOff, Delete, AlertCircle, X } from "lucide-react";
import { CATEGORIES, CATEGORY_OUTLET_HINT, REASONS, toKg, type Category, type Unit } from "@/lib/domain";
import { CATEGORY_HINT, CATEGORY_LABEL, REASON_LABEL, makeT, type Locale } from "@/lib/i18n";
import { enqueue } from "@/lib/offline";
import { CategoryDot } from "./ui";

interface Outlet { id: string; name: string; type: string }
interface Vessel { id: string; name: string; outlets: Outlet[] }
interface Props {
  locale: Locale;
  vessels: Vessel[];
  products: Array<{ id: string; name: string }>;
  containers: Array<{ id: string; name: string; tareKg: number }>;
}
type Toast = { kind: "good" | "bad" | "offline"; text: string; undoId?: string } | null;

const QUICK: Record<Unit, number[]> = { kg: [0.5, 1, 2, 5, 10], g: [100, 250, 500, 750], l: [0.5, 1, 2, 5, 10], ml: [] };
const remember = (k: string, v?: string) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* private mode */ } return null; };

/** Three taps: category → amount → save. Everything else is optional and remembered. */
export function Register({ locale, vessels, products, containers }: Props) {
  const t = makeT(locale);
  const router = useRouter();
  const fmt = useMemo(() => new Intl.NumberFormat(locale === "sv" ? "sv-SE" : "en-GB", { maximumFractionDigits: 2 }), [locale]);

  const [vesselId, setVesselId] = useState(vessels[0]?.id ?? "");
  const [category, setCategory] = useState<Category | null>(null);
  const [digits, setDigits] = useState("");
  const [unit, setUnit] = useState<Unit>("kg");
  const [outletId, setOutletId] = useState("");
  const [reason, setReason] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [containerId, setContainerId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    const saved = remember("fw_vessel");
    if (saved && vessels.some(v => v.id === saved)) setVesselId(saved);
  }, [vessels]);

  const vessel = vessels.find(v => v.id === vesselId);
  const outlets = vessel?.outlets ?? [];
  const quantity = Number(digits.replace(",", ".")) || 0;
  const tare = containers.find(c => c.id === containerId)?.tareKg ?? 0;
  const net = Math.max(0, toKg(quantity, unit) - tare);
  const ready = !!category && !!outletId && net > 0 && !saving;

  function show(next: Toast, ms = 5000) {
    clearTimeout(toastTimer.current);
    setToast(next);
    if (next) toastTimer.current = setTimeout(() => setToast(null), ms);
  }

  function pick(c: Category) {
    setCategory(c);
    setUnit(c === "beverage" ? "l" : "kg");
    setDigits(""); setReason(null); setProductId(null); setContainerId(null); setNote(""); setPhoto(null);
    const last = remember(`fw_outlet_${vesselId}_${c}`);
    const hinted = outlets.find(o => CATEGORY_OUTLET_HINT[c]?.includes(o.type as never));
    setOutletId(outlets.find(o => o.id === last)?.id ?? hinted?.id ?? (outlets.length === 1 ? outlets[0].id : ""));
    window.scrollTo({ top: 0 });
  }

  const press = useCallback((k: string) => {
    setDigits(d => {
      if (k === "back") return d.slice(0, -1);
      if (k === ",") return d.includes(",") ? d : (d || "0") + ",";
      const [int, dec] = d.split(",");
      if (dec !== undefined ? dec.length >= 2 : int.length >= 5) return d;
      return d === "0" ? k : d + k;
    });
  }, []);

  async function save() {
    if (!ready || !category) return;
    setSaving(true);
    const clientId = crypto.randomUUID();
    const payload = {
      outletId, category, quantity, unit, clientId,
      ...(tare ? { tareKg: tare } : {}), ...(reason ? { reason } : {}), ...(productId ? { productId } : {}),
      ...(note.trim() ? { notes: note.trim() } : {}), ...(photo ? { photo } : {}),
      occurredAt: new Date().toISOString()
    };
    const label = `${CATEGORY_LABEL[category][locale]} · ${fmt.format(net)} kg`;
    remember(`fw_outlet_${vesselId}_${category}`, outletId);
    let res: Response | null = null;
    try {
      res = await fetch("/api/v1/waste", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    } catch { /* no connection */ }

    if (!res || res.status >= 500) {
      enqueue({ clientId, payload, label, queuedAt: Date.now() });
      show({ kind: "offline", text: t("Sparad offline: {x}. Skickas automatiskt.", "Saved offline: {x}. Will be sent automatically.", { x: label }) });
      setCategory(null);
    } else if (res.ok) {
      const { data } = await res.json();
      show({ kind: "good", text: t("Sparat: {x}", "Saved: {x}", { x: label }), undoId: data.id }, 7000);
      setCategory(null);
      router.refresh();
    } else if (res.status === 401) {
      window.location.assign("/login");
    } else {
      const body = await res.json().catch(() => null);
      show({ kind: "bad", text: body?.error?.message ?? t("Kunde inte spara. Försök igen.", "Could not save. Try again.") }, 7000);
    }
    setSaving(false);
  }

  async function undo(id: string) {
    const res = await fetch(`/api/v1/waste/${id}`, { method: "DELETE" }).catch(() => null);
    show(res?.ok ? { kind: "good", text: t("Registreringen ångrades", "The entry was undone") } : { kind: "bad", text: t("Kunde inte ångra", "Could not undo") }, 3000);
    router.refresh();
  }

  // Physical keyboards work too: digits, comma, backspace, Enter to save, Esc to go back.
  useEffect(() => {
    if (!category) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || e.metaKey || e.ctrlKey) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "," || e.key === ".") press(",");
      else if (e.key === "Backspace") press("back");
      else if (e.key === "Enter") { e.preventDefault(); save(); }
      else if (e.key === "Escape") setCategory(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    try { setPhoto(await downscale(file)); }
    catch { show({ kind: "bad", text: t("Kunde inte läsa bilden", "Could not read the image") }); }
  }

  const toastEl = toast && (
    <div className="toasts" role="status" aria-live="polite">
      <div className={`toast ${toast.kind === "bad" ? "bad" : "good"}`}>
        {toast.kind === "good" ? <CheckCircle2 size={20} /> : toast.kind === "offline" ? <CloudOff size={20} /> : <AlertCircle size={20} />}
        <span>{toast.text}</span>
        {toast.undoId && <button type="button" onClick={() => undo(toast.undoId!)}>{t("Ångra", "Undo")}</button>}
      </div>
    </div>
  );

  if (!vessels.length || !vessels.some(v => v.outlets.length)) {
    return <div className="card empty"><strong>{t("Inga serveringsställen ännu", "No outlets yet")}</strong>{t("En servicechef eller administratör behöver lägga till minst ett serveringsställe.", "A service manager or administrator needs to add at least one outlet.")}</div>;
  }

  if (!category) {
    return (
      <div className="stack">
        {vessels.length > 1 && (
          <div className="chips" role="group" aria-label={t("Fartyg", "Vessel")}>
            {vessels.map(v => (
              <button key={v.id} type="button" className="chip" aria-pressed={v.id === vesselId} onClick={() => { setVesselId(v.id); remember("fw_vessel", v.id); }}>{v.name}</button>
            ))}
          </div>
        )}
        <div className="tiles">
          {CATEGORIES.map(c => (
            <button key={c} type="button" className="tile" onClick={() => pick(c)}>
              <CategoryDot category={c} size={26} />
              <div><strong>{CATEGORY_LABEL[c][locale]}</strong><span>{CATEGORY_HINT[c][locale]}</span></div>
            </button>
          ))}
        </div>
        {toastEl}
      </div>
    );
  }

  const saveButton = (
    <button type="button" className="btn primary xl block" disabled={!ready} onClick={save}>
          <Check size={22} aria-hidden />
          {saving ? t("Sparar…", "Saving…")
            : net <= 0 ? t("Ange mängd", "Enter an amount")
            : !outletId ? t("Välj var", "Choose where")
            : t("Spara {x} kg", "Save {x} kg", { x: fmt.format(net) })}
        </button>
  );
  const units: Unit[] = category === "beverage" ? ["l", "kg"] : ["kg", "g"];
  return (
    <div className="stack">
      <div className="reg">
        <div className="card stack">
          <div className="reg-head">
            <button type="button" className="icon-btn" onClick={() => setCategory(null)} aria-label={t("Tillbaka", "Back")}><ArrowLeft size={22} /></button>
            <CategoryDot category={category} />
            <div className="grow"><h2>{CATEGORY_LABEL[category][locale]}</h2><div className="small muted">{vessel?.name}</div></div>
            <div className="seg" role="group" aria-label={t("Enhet", "Unit")}>
              {units.map(u => <button key={u} type="button" aria-pressed={unit === u} onClick={() => setUnit(u)}>{u === "l" ? "liter" : u}</button>)}
            </div>
          </div>
          <div className="amount" aria-live="polite">
            <output className={digits ? "" : "zero"}>{digits || "0"}</output><span>{unit === "l" ? "l" : unit}</span>
          </div>
          {tare > 0 && <div className="small muted" style={{ textAlign: "center" }}>{t("Netto efter kärl: {x} kg", "Net after container: {x} kg", { x: fmt.format(net) })}</div>}
          <div className="chips" style={{ justifyContent: "center" }}>
            {QUICK[unit].map(q => <button key={q} type="button" className="chip" onClick={() => setDigits(String(q).replace(".", ","))}>{fmt.format(q)}</button>)}
          </div>
          <div className="pad">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0"].map(k => <button key={k} type="button" onClick={() => press(k)}>{k}</button>)}
            <button type="button" onClick={() => press("back")} aria-label={t("Radera", "Delete")}><Delete size={24} /></button>
          </div>
          <div className="only-wide">{saveButton}</div>
        </div>

        <div className="card stack">
          <div>
            <div className="group-label">{t("Var?", "Where?")}</div>
            <div className="chips">
              {outlets.map(o => <button key={o.id} type="button" className="chip" aria-pressed={outletId === o.id} onClick={() => setOutletId(o.id)}>{o.name}</button>)}
            </div>
          </div>
          <div>
            <div className="group-label">{t("Varför? (valfritt)", "Why? (optional)")}</div>
            <div className="chips">
              {REASONS[category].map(r => <button key={r} type="button" className="chip" aria-pressed={reason === r} onClick={() => setReason(reason === r ? null : r)}>{REASON_LABEL[r][locale]}</button>)}
            </div>
          </div>
          {products.length > 0 && (
            <label className="field">
              <span className="group-label" style={{ margin: 0 }}>{t("Vad? (valfritt)", "What? (optional)")}</span>
              <select value={productId ?? ""} onChange={e => setProductId(e.target.value || null)}>
                <option value="">{t("Blandat / vet ej", "Mixed / unknown")}</option>
                {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
          {containers.length > 0 && unit !== "l" && (
            <div>
              <div className="group-label">{t("Vägt i kärl? (valfritt)", "Weighed in a container? (optional)")}</div>
              <div className="chips">
                {containers.map(c => <button key={c.id} type="button" className="chip" aria-pressed={containerId === c.id} onClick={() => setContainerId(containerId === c.id ? null : c.id)}>{c.name} · {fmt.format(c.tareKg)} kg</button>)}
              </div>
            </div>
          )}
          <div className="row">
            {photo ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo} alt="" className="thumb" />
                <button type="button" className="btn quiet sm" onClick={() => setPhoto(null)}><X size={16} /> {t("Ta bort foto", "Remove photo")}</button>
              </>
            ) : (
              <label className="btn ghost sm" style={{ cursor: "pointer" }}>
                <Camera size={16} aria-hidden /> {t("Lägg till foto", "Add photo")}
                <input type="file" accept="image/*" capture="environment" className="sr" onChange={e => onPhoto(e.target.files?.[0])} />
              </label>
            )}
          </div>
          <label className="field"><span className="sr">{t("Anteckning", "Note")}</span>
            <input value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder={t("Anteckning (valfritt)", "Note (optional)")} />
          </label>
        </div>
      </div>

      <div className="savebar only-narrow">{saveButton}</div>
      {toastEl}
    </div>
  );
}

/** Shrinks a camera photo to a small JPEG so it uploads quickly over ship Wi-Fi. */
async function downscale(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  let side = 1000, quality = 0.72, out = "";
  for (let i = 0; i < 4; i++) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    out = canvas.toDataURL("image/jpeg", quality);
    if (out.length < 380_000) break;
    side *= 0.75; quality -= 0.1;
  }
  return out;
}
