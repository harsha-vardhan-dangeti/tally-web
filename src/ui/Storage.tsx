import { useEffect, useState } from "react";
import { exportJSON, expenseTitle, load, retryUnsaved, showToast, useTally, type Expense, type StorageProblem } from "../data/store";
import { formatMoney } from "../core/money";
import { t } from "../i18n";
import { backupFileName, download } from "./download";
import { Icon } from "./icons";

const saveBackup = () => download(backupFileName(), exportJSON(), "application/json");

/** Changes the browser refused to save. They're kept here, out of the totals, until they save. */
export function UnsavedBar() {
  const { unsaved, storageFull } = useTally();
  const [busy, setBusy] = useState(false);
  const any = unsaved.length > 0;

  // They exist only in this page, so closing it would lose them.
  useEffect(() => {
    if (!any) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [any]);

  if (!any) return null;
  const only = unsaved.length === 1 && unsaved[0].write;
  const expense = only && only.store === "expenses" && "put" in only ? (only.put as Expense) : null;
  const retry = async () => {
    setBusy(true);
    const ok = await retryUnsaved();
    setBusy(false);
    showToast(ok ? t("Saved") : t("Still couldn't save"));
  };
  return (
    <div className="update-bar unsaved-bar" role="alert">
      <Icon name="alert" size={20} />
      <div className="grow col gap4">
        <span>{expense ? t("{name} isn't saved, so it's not in your totals.", { name: `${expenseTitle(expense)} · ${formatMoney(expense.amount)}` })
          : unsaved.length === 1 ? t("1 change isn't saved, so it's not in your totals.")
          : t("{n} changes aren't saved, so they're not in your totals.", { n: unsaved.length })}</span>
        <span className="small">{storageFull ? t("Your browser's storage is full. Free up some space on this device, then try again.")
          : t("Your browser couldn't save. Try again, or download a backup so nothing is lost.")}</span>
        <div className="row gap8 wrap">
          <button className="btn primary" disabled={busy} onClick={() => void retry()}>{t("Try again")}</button>
          <button className="btn" onClick={saveBackup}>{t("Download backup")}</button>
        </div>
      </div>
    </div>
  );
}

/** In place of the app while its saved data can't be opened. The language setting can't be read either, so this is in English. */
export function StorageHelp({ problem }: { problem: StorageProblem }) {
  const [busy, setBusy] = useState(false);
  if (problem === "outdated") {
    return (
      <div className="lock">
        <div className="col gap16" style={{ alignItems: "center", maxWidth: 420 }}>
          <h2>Reload to update Tally</h2>
          <p className="t-muted" style={{ margin: 0 }}>This page is an older version than the one that last saved your data. Your data is fine. If reloading doesn't help, close every Tally tab and open it again.</p>
          <button className="btn primary" onClick={() => location.reload()}>Reload</button>
        </div>
      </div>
    );
  }
  return (
    <div className="lock">
      <div className="col gap16" style={{ maxWidth: 420, textAlign: "left" }}>
        <h2>Tally can't open its storage</h2>
        <p className="t-muted" style={{ margin: 0 }}>Tally keeps your expenses in this browser, and the browser isn't allowing it right now. Tally hasn't deleted anything. Check these:</p>
        <ul className="col gap8" style={{ margin: 0, paddingLeft: 20 }}>
          <li><b>Private window:</b> open Tally in a normal window instead.</li>
          <li><b>Blocked site data:</b> in your browser's settings, allow cookies and site data for this site.</li>
          <li><b>Full device:</b> free up some space.</li>
        </ul>
        <div className="row gap8 wrap">
          <button className="btn primary" disabled={busy} onClick={async () => { setBusy(true); await load(); setBusy(false); }}>Try again</button>
          <button className="btn" onClick={() => location.reload()}>Reload</button>
        </div>
      </div>
    </div>
  );
}

/** While the saved data is being read. Some browsers never answer, so after a while there's a way out. */
export function Opening({ blocked }: { blocked: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const id = setTimeout(() => setSlow(true), 10_000); return () => clearTimeout(id); }, []);
  return (
    <div className="lock">
      <div className="col gap16" style={{ alignItems: "center", maxWidth: 320 }}>
        <span className="t-muted">
          {blocked ? "Tally is open in another tab or window. Close it to finish updating; this page continues on its own."
            : slow ? "This is taking longer than usual. Your browser hasn't opened Tally's storage yet." : "Loading…"}
        </span>
        {slow && !blocked && <button className="btn primary" onClick={() => location.reload()}>Reload</button>}
      </div>
    </div>
  );
}
