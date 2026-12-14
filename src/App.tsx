import { useCallback, useEffect, useMemo, useState } from "react";
import { getState, handleUrlActions, load, runDue, useTally, type Expense } from "./data/store";
import { DEMO } from "./data/demo";
import { openDemo } from "./data/demoStore";
import { Icon } from "./ui/icons";
import { Sheet, ToastHost, UpdateBar, useLongPress } from "./ui/components";
import { Home } from "./screens/Dashboard";
import { Activity } from "./screens/Activity";
import { Reports } from "./screens/Reports";
import { Accounts } from "./screens/Accounts";
import { ImportSheet } from "./screens/Import";
import { QuickAdd, SmartAdd } from "./screens/AddSheets";
import { GroupBillAdd } from "./screens/Groups";
import { Detail } from "./screens/Detail";
import { IncomeEditor } from "./screens/Calendar";
import { Plan } from "./screens/Plan";
import { Inbox, Recap, Search, Settings } from "./screens/More";
import { Welcome } from "./screens/Welcome";
import { People } from "./screens/People";
import { RecapShare, type RecapMonth } from "./screens/RecapShare";
import { FeedbackSheet } from "./screens/Feedback";
import { t } from "./i18n";
import { ShellContext } from "./ui/ProfileMenu";
import { Opening, StorageHelp, UnsavedBar } from "./ui/Storage";
import { DemoBar } from "./ui/DemoBar";
import { Sidebar } from "./ui/Sidebar";
import { unlock } from "./screens/lock";
import { startCloud } from "./data/cloud";

type Tab = "home" | "activity" | "reports" | "plan" | "people" | "accounts" | "inbox";

// Read once at startup, before the tab effect rewrites the URL.
const INITIAL_SEARCH = typeof location !== "undefined" ? location.search : "";
let urlHandled = false;
type SheetName = "quickAdd" | "smartAdd" | "scan" | "import" | "income" | "groupBill" | "more" | "search" | "recap" | "recapShare" | "settings" | "feedback" | null;

/** `phone`: shown in the phone's tab bar too. Accounts is reached from Home's net worth card there. */
/** `phone`: in the phone's tab bar, two each side of the add button; the rest are under More. */
const TABS: { id: Tab; label: string; icon: string; phone: boolean }[] = [
  { id: "home", label: "Home", icon: "home", phone: true },
  { id: "activity", label: "Activity", icon: "inbox", phone: true },
  { id: "accounts", label: "Accounts", icon: "card", phone: true },
  { id: "reports", label: "Reports", icon: "chart", phone: false },
  { id: "plan", label: "Plan", icon: "target", phone: false },
  { id: "people", label: "People", icon: "split", phone: false },
  { id: "inbox", label: "Inbox", icon: "check", phone: false },
];

// Links and bookmarks from before the redesign used #finances.
const tabFromHash = (): Tab => (location.hash === "#finances" ? "reports" : TABS.find((t) => `#${t.id}` === location.hash)?.id ?? "home");

export function App() {
  const s = useTally();
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [addDate, setAddDate] = useState<Date | null>(null);
  const [recapMonth, setRecapMonth] = useState<RecapMonth>("this");
  const [dbBlocked, setDbBlocked] = useState(false);
  const [locked, setLocked] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => { void (DEMO ? openDemo() : load()); }, []);

  // Signed in with Google: pick up the session and keep this device in step with the others.
  // Bills that fell due are added after that, in case another device already added or changed them.
  useEffect(() => { if (s.ready) void startCloud().finally(() => runDue()); }, [s.ready]);

  // Tally may stay open for days: when it comes back into view, add bills and income that fell due meanwhile.
  useEffect(() => {
    if (!s.ready) return;
    const onVisible = () => { if (document.visibilityState === "visible") runDue(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [s.ready]);

  // Another tab on the previous version can hold the database while this one upgrades it.
  useEffect(() => {
    const onBlocked = () => setDbBlocked(true);
    window.addEventListener("tally:db-blocked", onBlocked);
    return () => window.removeEventListener("tally:db-blocked", onBlocked);
  }, []);

  // Widgets open a tab by setting the hash (e.g. #plan) without reloading the page.
  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Lets the website greet returning users with "Open your Tally". Holds no expense data.
  useEffect(() => {
    if (!s.settings.onboarded || DEMO) return;
    try { localStorage.setItem("tally:onboarded", "1"); } catch { /* storage blocked */ }
  }, [s.settings.onboarded]);

  // Lock on start, and when coming back after the chosen time away (Settings → Ask again after).
  useEffect(() => {
    if (!s.ready || !s.settings.lockCredentialId) return;
    setLocked(true);
    let hiddenAt = 0;
    const onVis = () => {
      const wait = getState().settings.lockAfter * 60_000;
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); if (!wait) setLocked(true); }
      else if (hiddenAt && Date.now() - hiddenAt >= wait) setLocked(true);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [s.ready, s.settings.lockCredentialId]);

  useEffect(() => {
    // With the lock on, a link only logs once the owner has unlocked.
    if (DEMO || !s.ready || !s.settings.onboarded || urlHandled || (s.settings.lockCredentialId && !unlocked)) return;
    urlHandled = true; // StrictMode runs effects twice in dev; log only once.
    handleUrlActions(INITIAL_SEARCH, (name) => setSheet(name));
  }, [s.ready, s.settings.onboarded, s.settings.lockCredentialId, unlocked]);

  // The website's Help and feedback link, for anyone: setting Tally up comes after.
  useEffect(() => { if (s.ready && new URLSearchParams(INITIAL_SEARCH).has("feedback")) setSheet("feedback"); }, [s.ready]);

  useEffect(() => {
    history.replaceState(null, "", tab === "home" ? location.pathname : `#${tab}`);
    window.scrollTo(0, 0);
  }, [tab]);

  const openDetail = useCallback((e: Expense) => setDetailId(e.id), []);
  const shell = useMemo(() => ({
    openSettings: () => setSheet("settings"),
    openFeedback: () => setSheet("feedback"),
    openRecapShare: (m: RecapMonth) => { setRecapMonth(m); setSheet("recapShare"); },
  }), []);
  const close = useCallback(() => setSheet(null), []);
  // A new value each time the form opens, and only then: a fresh object on every render would clear what's typed.
  const incomeValue = useMemo(() => (sheet === "income" ? { income: null, day: addDate ?? new Date() } : null), [sheet]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard shortcuts for desktop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (sheet || detailId || e.metaKey || e.ctrlKey || e.altKey || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      if (e.key === "n" || e.key === "N") { e.preventDefault(); setSheet("quickAdd"); }
      if (e.key === "s" || e.key === "S") { e.preventDefault(); setSheet("smartAdd"); }
      if (e.key === "i" || e.key === "I") { e.preventDefault(); setSheet("income"); }
      if (e.key === "g" || e.key === "G") { e.preventDefault(); setSheet("groupBill"); }
      if (e.key === "/") { e.preventDefault(); setSheet("search"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, detailId]);

  if (!s.ready) return s.problem ? <StorageHelp problem={s.problem} /> : <Opening blocked={dbBlocked} />;
  if (!s.settings.onboarded) return <><UnsavedBar /><Welcome /><FeedbackSheet open={sheet === "feedback"} onClose={close} /><ToastHost /></>;

  const pending = s.expenses.filter((e) => e.pending).length;
  // Inbox only matters when an iPhone Shortcut has captured something to review.
  const tabs = TABS.filter((t) => t.id !== "inbox" || pending > 0 || tab === "inbox");
  const phoneTabs = tabs.filter((t) => t.phone);
  const moreTabs = tabs.filter((t) => !t.phone);

  return (
    <ShellContext.Provider value={shell}>
    <div className="shell">
      <Sidebar current={tab} onSelect={(id) => setTab(id as Tab)} onAdd={() => setSheet("quickAdd")} onIncome={() => setSheet("income")} onSmart={() => setSheet("smartAdd")}
        items={tabs.map((x) => ({ id: x.id, label: t(x.label), icon: x.icon, badge: x.id === "inbox" ? pending : undefined }))} />

      <main className="main">
        {DEMO && <DemoBar />}
        <UpdateBar />
        <UnsavedBar />
        {tab === "home" && (
          <Home onOpen={openDetail} onAdd={(day) => { setAddDate(day ?? null); setSheet("quickAdd"); }} onSearch={() => setSheet("search")}
            onIncome={() => setSheet("income")} onScan={() => setSheet("scan")} onImport={() => setSheet("import")} onRecap={() => setSheet("recap")} onInbox={() => setTab("inbox")} onSettings={() => setSheet("settings")} go={setTab} />
        )}
        {tab === "activity" && (
          <Activity onOpen={openDetail} onAdd={(day) => { setAddDate(day ?? null); setSheet("quickAdd"); }} onSearch={() => setSheet("search")} onImport={() => setSheet("import")} />
        )}
        {tab === "reports" && <Reports onOpen={openDetail} />}
        {tab === "plan" && <Plan />}
        {tab === "people" && <People />}
        {tab === "accounts" && <Accounts onOpen={openDetail} />}
        {tab === "inbox" && <Inbox onOpen={openDetail} />}
      </main>

      <nav className="tabbar" aria-label="Main">
        {phoneTabs.slice(0, 2).map((x) => (
          <button key={x.id} className="tab" aria-current={tab === x.id ? "page" : undefined} onClick={() => setTab(x.id)}>
            <Icon name={x.icon} />{t(x.label)}
          </button>
        ))}
        <AddFab onTap={() => setSheet("quickAdd")} onLong={() => setSheet("smartAdd")} />
        {phoneTabs.slice(2, 3).map((x) => (
          <button key={x.id} className="tab" aria-current={tab === x.id ? "page" : undefined} onClick={() => setTab(x.id)}>
            <Icon name={x.icon} />{t(x.label)}
          </button>
        ))}
        <button className="tab" aria-current={moreTabs.some((x) => x.id === tab) ? "page" : undefined} onClick={() => setSheet("more")}
          aria-label={pending ? `${t("More")}, ${pending} to review` : t("More")}>
          <Icon name="grid" />{t("More")}
          {pending > 0 && <span className="badge">{pending}</span>}
        </button>
      </nav>
      <Sheet open={sheet === "more"} onClose={close} title={t("More")}>
        <div className="card flush divided">
          {moreTabs.map((x) => (
            <button key={x.id} className="list-row row-btn" aria-current={tab === x.id ? "page" : undefined} onClick={() => { setTab(x.id); close(); }}>
              <span className="acct-icon"><Icon name={x.icon} size={18} /></span>
              <span className="grow t-strong">{t(x.label)}</span>
              {x.id === "inbox" && pending > 0 && <span className="badge-inline">{pending}</span>}
              <Icon name="next" size={16} />
            </button>
          ))}
          <button className="list-row row-btn" onClick={() => setSheet("settings")}>
            <span className="acct-icon"><Icon name="gear" size={18} /></span>
            <span className="grow t-strong">{t("Settings")}</span>
            <Icon name="next" size={16} />
          </button>
        </div>
      </Sheet>

      <QuickAdd open={sheet === "quickAdd"} initialDate={addDate} onClose={() => { setAddDate(null); close(); }} onSmart={() => setSheet("smartAdd")}
        onIncome={() => setSheet("income")} onGroupBill={() => setSheet("groupBill")} />
      <GroupBillAdd open={sheet === "groupBill"} onClose={close} />
      <IncomeEditor value={incomeValue} onClose={() => { setAddDate(null); close(); }} />
      <SmartAdd open={sheet === "smartAdd" || sheet === "scan"} scan={sheet === "scan"} onClose={close} />
      <ImportSheet open={sheet === "import"} onClose={close} />
      <Search open={sheet === "search"} onClose={close} onOpen={(e) => { setSheet(null); setDetailId(e.id); }} />
      <Recap open={sheet === "recap"} onClose={close} onShare={() => { setRecapMonth("this"); setSheet("recapShare"); }} />
      <RecapShare open={sheet === "recapShare"} initial={recapMonth} onClose={close} />
      <Settings open={sheet === "settings"} onClose={close} onFeedback={() => setSheet("feedback")} />
      <FeedbackSheet open={sheet === "feedback"} onClose={close} />
      <Detail id={detailId} onClose={() => setDetailId(null)} />
      <ToastHost />

      {locked && (
        <div className="lock">
          <div className="col gap16" style={{ alignItems: "center" }}>
            <Icon name="lock" size={40} />
            <h2>Tally is locked</h2>
            <button className="btn primary" onClick={async () => { if (await unlock(s.settings.lockCredentialId!)) { setLocked(false); setUnlocked(true); } }}>Unlock</button>
          </div>
        </div>
      )}
    </div>
    </ShellContext.Provider>
  );
}

function AddFab({ onTap, onLong }: { onTap: () => void; onLong: () => void }) {
  const press = useLongPress(onTap, onLong);
  return (
    <button className="fab" aria-label={t("Add expense")} {...press}>
      <Icon name="plus" size={28} stroke={2.4} />
    </button>
  );
}
