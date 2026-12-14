import { useState } from "react";
import { setSettings, useTally } from "../data/store";
import { homeCards, moveCard, type HomeCard, type HomeCardSetting } from "../core/homeCards";
import { t } from "../i18n";
import { Icon } from "./icons";
import { Sheet, Toggle } from "./components";

export const homeCardTitle = (id: HomeCard): string => ({
  month: t("This month"), upcoming: t("Coming up"), where: t("Where it went"), recent: t("Recent"), cards: t("Credit cards"), worth: t("Net worth"),
})[id];

/** Choose which cards Home shows, and in what order. */
export function HomeCardsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useTally();
  const list = homeCards(s.settings.homeCards);
  const [moved, setMoved] = useState("");
  const save = (next: HomeCardSetting[]) => setSettings({ homeCards: next });
  const move = (id: HomeCard, by: 1 | -1) => {
    const next = moveCard(list, id, by);
    if (next === list) return;
    save(next);
    setMoved(t("{name}: {n} of {total}", { name: homeCardTitle(id), n: next.findIndex((c) => c.id === id) + 1, total: next.length }));
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("Customise Home")}>
      <p className="t-muted small flat">{t("Turn off what you don't need and put the rest in your order. A card waits out of sight until it has something to show.")}</p>
      <ul className="home-cards card flush divided">
        {list.map((c, i) => {
          const name = homeCardTitle(c.id);
          return (
            <li key={c.id}>
              <Toggle label={name} checked={!c.hidden} onChange={(on) => save(list.map((x) => (x.id === c.id ? { id: x.id, ...(on ? {} : { hidden: true as const }) } : x)))} />
              {/* aria-disabled, not disabled: the button keeps the focus when the card reaches the end. */}
              <button className="icon-btn" aria-label={t("Move {name} up", { name })} aria-disabled={i === 0} onClick={() => move(c.id, -1)}><Icon name="up" size={18} /></button>
              <button className="icon-btn" aria-label={t("Move {name} down", { name })} aria-disabled={i === list.length - 1} onClick={() => move(c.id, 1)}><Icon name="down" size={18} /></button>
            </li>
          );
        })}
      </ul>
      <span className="visually-hidden" role="status">{moved}</span>
      {s.settings.homeCards && <button className="btn" onClick={() => { setSettings({ homeCards: undefined }); setMoved(""); }}>{t("Back to the usual order")}</button>}
    </Sheet>
  );
}
