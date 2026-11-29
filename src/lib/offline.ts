/** Client-side queue for registrations made while the ship is offline. */
const KEY = "fw_queue_v1";

export interface Queued { clientId: string; payload: Record<string, unknown>; label: string; queuedAt: number }

export function readQueue(): Queued[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; }
}
function writeQueue(q: Queued[]) {
  localStorage.setItem(KEY, JSON.stringify(q));
  window.dispatchEvent(new Event("fw-queue"));
}
export function enqueue(item: Queued) {
  writeQueue([...readQueue(), item]);
}

let flushing = false;
/** Sends queued registrations. Server-side clientId makes resends harmless. */
export async function flushQueue(): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (const item of readQueue()) {
      let res: Response;
      try {
        res = await fetch("/api/v1/waste", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item.payload) });
      } catch { break; } // still offline
      if (res.status === 401) break; // signed out: keep the queue until someone signs in
      // Success, or rejected for good (e.g. validation): either way it leaves the queue.
      if (res.ok || (res.status >= 400 && res.status < 500)) {
        writeQueue(readQueue().filter(q => q.clientId !== item.clientId));
        if (res.ok) sent++;
      } else break;
    }
  } finally { flushing = false; }
  return sent;
}
