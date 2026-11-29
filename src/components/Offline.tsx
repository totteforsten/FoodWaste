"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudOff, RefreshCw } from "lucide-react";
import { flushQueue, readQueue } from "@/lib/offline";
import { makeT, type Locale } from "@/lib/i18n";

/** Shows how many registrations wait for a connection and sends them when it returns. */
export function OfflineSync({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  const router = useRouter();
  const [waiting, setWaiting] = useState(0);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const refresh = () => { setWaiting(readQueue().length); setOnline(navigator.onLine); };
    const sync = async () => { if (await flushQueue()) router.refresh(); refresh(); };
    refresh(); sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", refresh);
    window.addEventListener("fw-queue", refresh);
    const timer = setInterval(() => { if (readQueue().length) sync(); }, 20000);
    return () => { window.removeEventListener("online", sync); window.removeEventListener("offline", refresh); window.removeEventListener("fw-queue", refresh); clearInterval(timer); };
  }, [router]);

  if (online && !waiting) return null;
  return (
    <div className="toasts" style={{ bottom: "auto", top: 14 }} role="status">
      <div className="toast">
        {online ? <RefreshCw size={18} className="spin" aria-hidden /> : <CloudOff size={18} aria-hidden />}
        {waiting
          ? t("{n} registrering(ar) skickas när nätet är tillbaka", "{n} entr(ies) will be sent when the connection is back", { n: waiting })
          : t("Offline – du kan fortsätta registrera", "Offline – you can keep registering")}
      </div>
    </div>
  );
}
