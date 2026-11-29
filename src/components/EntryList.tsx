import { Undo2, Camera } from "lucide-react";
import type { Session } from "@/lib/auth";
import type { recentEntries } from "@/lib/queries";
import { CATEGORY_LABEL, REASON_LABEL, label } from "@/lib/i18n";
import { kg, time } from "@/lib/format";
import { CategoryDot } from "./ui";
import { ConfirmSubmit } from "./client";
import { deleteEntryAction } from "@/app/actions";

type Rows = Awaited<ReturnType<typeof recentEntries>>;

/** Compact list of registrations with an undo for the ones the user may remove. */
export function EntryList({ rows, s, back, empty }: { rows: Rows; s: Session; back: string; empty: string }) {
  const { t, locale } = s;
  if (!rows.length) return <div className="empty">{empty}</div>;
  const dayAgo = Date.now() - 86400_000;
  return (
    <div className="list">
      {rows.map(({ entry: e, outlet, product }) => {
        const mayUndo = s.user.role === "crew" ? e.createdBy === s.user.id && e.createdAt.getTime() > dayAgo : s.user.role !== "viewer";
        return (
          <div className="list-item" key={e.id}>
            <CategoryDot category={e.category} />
            <div className="grow">
              <strong className="tnum">{kg(e.weightKg, locale)}</strong> · {label(CATEGORY_LABEL, e.category, locale)}
              {product && <> · {product}</>}
              <div className="small muted">
                {time(e.occurredAt, locale, s.org.timezone)} · {outlet}
                {e.reason && <> · {label(REASON_LABEL, e.reason, locale)}</>}
                {e.createdByName && <> · {e.createdByName}</>}
                {e.hasPhoto && <> · <a href={`/api/v1/waste/${e.id}/photo`} target="_blank"><Camera size={13} aria-hidden style={{ verticalAlign: "-2px" }} /> {t("foto", "photo")}</a></>}
              </div>
            </div>
            {mayUndo && (
              <form action={deleteEntryAction}>
                <input type="hidden" name="id" value={e.id} />
                <input type="hidden" name="back" value={back} />
                <ConfirmSubmit className="btn quiet sm" message={t("Ta bort registreringen på {x}?", "Remove the {x} entry?", { x: kg(e.weightKg, locale) })}>
                  <Undo2 size={15} aria-hidden /> {t("Ångra", "Undo")}
                </ConfirmSubmit>
              </form>
            )}
          </div>
        );
      })}
    </div>
  );
}
