import { useEffect, useState } from "react";
import { addMissed, missedDues, showToast, useTally } from "../data/store";
import { formatMoney } from "../core/money";
import { dateLocale, t } from "../i18n";
import { Sheet } from "./components";

const KIND = { bill: "Bill", emi: "EMI", income: "Income", transfer: "Transfer" } as const;

/** Repeating payments and income that came due while Tally was closed: tick the ones that happened. */
export function MissedSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useTally();
  const list = open ? missedDues(s) : [];
  const [skip, setSkip] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (open) setSkip(new Set(missedDues().filter((m) => m.alreadyLogged).map((m) => m.key)));
  }, [open]);
  const chosen = list.filter((m) => !skip.has(m.key));
  const toggle = (key: string) => setSkip((old) => { const n = new Set(old); if (!n.delete(key)) n.add(key); return n; });
  const finish = () => {
    const undo = addMissed(chosen.map((m) => m.key));
    showToast(chosen.length ? t("Added {n}", { n: chosen.length }) : t("None added"), undo);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("While you were away")}>
      <p className="t-muted small" style={{ margin: 0 }}>{t("These came due while Tally was closed. Untick any that didn't happen. The ones you leave ticked are added on their own dates.")}</p>
      <div className="card flush divided pick-rows" style={{ background: "var(--surface-2)" }}>
        {list.map((m) => (
          <label key={m.key} className="list-row" style={{ cursor: "pointer" }}>
            <input type="checkbox" checked={!skip.has(m.key)} onChange={() => toggle(m.key)} />
            <span className="grow col" style={{ minWidth: 0 }}>
              <span className="small ellipsis">{m.label}</span>
              <span className="tiny t-muted">{new Date(m.at).toLocaleDateString(dateLocale(), { day: "numeric", month: "long", year: "numeric" })} · {t(KIND[m.kind])}</span>
              {m.alreadyLogged && <span className="tiny" style={{ color: "var(--warn)" }}>{t("Looks already added")}</span>}
            </span>
            <span className={`num small${m.kind === "income" ? " in" : ""}`}>{m.kind === "income" ? "+" : m.kind === "transfer" ? "" : "−"}{formatMoney(m.amount)}</span>
          </label>
        ))}
      </div>
      <button className="btn primary block" disabled={!list.length} onClick={finish}>{chosen.length ? t("Add {n}", { n: chosen.length }) : t("Don't add any")}</button>
    </Sheet>
  );
}
