"use client";
import type { ReactNode } from "react";

export function PrintButton({ label, children }: { label: string; children: ReactNode }) {
  return <button type="button" className="btn ghost" onClick={() => window.print()}>{children} {label}</button>;
}
