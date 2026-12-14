import { useState } from "react";
import { exportJSON, setSettings, showToast } from "../data/store";
import { BackupError } from "../data/backup";
import { MIN_PASSWORD, protect, unprotect } from "../data/protectedBackup";
import { t } from "../i18n";
import { Field } from "./components";
import { backupFileName, download } from "./download";

/** Choose a password, then save a backup only it can open. */
export function ProtectBackup({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const differs = again.length > 0 && again !== password;
  const save = async () => {
    setBusy(true);
    try {
      download(backupFileName().replace(/\.json$/, "-protected.json"), await protect(exportJSON(), password), "application/json");
      setSettings({ lastBackupAt: Date.now() });
      onDone();
    } catch {
      showToast(t("Couldn't make the backup. Nothing was saved."));
      setBusy(false);
    }
  };
  return (
    <form className="card col gap8" style={{ background: "var(--surface-2)" }} onSubmit={(e) => { e.preventDefault(); if (password.length >= MIN_PASSWORD && again === password) void save(); }}>
      <Field label={t("Password for this backup")}>
        <input type="password" autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label={t("Type it again")}>
        <input type="password" autoComplete="new-password" value={again} aria-invalid={differs} onChange={(e) => setAgain(e.target.value)} />
      </Field>
      {differs && <span className="small" role="alert" style={{ color: "var(--danger)" }}>{t("The two passwords are different.")}</span>}
      <span className="small t-strong" style={{ color: "var(--warn)" }}>{t("Keep this password somewhere safe. Tally doesn't store it, and no one can open the backup without it.")}</span>
      <div className="row gap8 wrap">
        <button type="button" className="btn" onClick={onDone} disabled={busy}>{t("Cancel")}</button>
        <button className="btn primary" disabled={busy || password.length < MIN_PASSWORD || again !== password}>{busy ? t("Saving…") : t("Save protected backup")}</button>
      </div>
      <span className="tiny t-muted">{t("At least {n} characters. A few unrelated words work well.", { n: MIN_PASSWORD })}</span>
    </form>
  );
}

/** Asks for the password of a backup being restored. `onOpen` gets the backup inside it. */
export function OpenBackup({ text, onOpen, onCancel }: { text: string; onOpen: (json: string) => void; onCancel: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = async () => {
    setBusy(true);
    setError("");
    try { onOpen(await unprotect(text, password)); }
    catch (e) { setError(e instanceof BackupError ? e.message : "Couldn't read that file. Nothing on this device was changed."); }
    finally { setBusy(false); }
  };
  return (
    <form className="card col gap8" style={{ background: "var(--surface-2)" }} onSubmit={(e) => { e.preventDefault(); if (password) void open(); }}>
      <Field label={t("This backup has a password")}>
        <input type="password" autoComplete="off" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {error && <span className="small" role="alert" style={{ color: "var(--danger)" }}>{error}</span>}
      <div className="row gap8">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>{t("Cancel")}</button>
        <button className="btn primary" disabled={busy || !password}>{busy ? t("Opening…") : t("Open backup")}</button>
      </div>
    </form>
  );
}
