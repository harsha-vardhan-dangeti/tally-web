/** Home's cards below the main figure, in their usual order. */
export const HOME_CARDS = ["month", "upcoming", "where", "recent", "cards", "worth"] as const;
export type HomeCard = (typeof HOME_CARDS)[number];
/** Saved in settings, in the order chosen. */
export interface HomeCardSetting { id: HomeCard; hidden?: true }

/** Every card, in the saved order. Ones the saved list doesn't know (added later) go at the end. */
export function homeCards(saved: HomeCardSetting[] | undefined): HomeCardSetting[] {
  const list = saved ?? [];
  return [...list, ...HOME_CARDS.filter((id) => !list.some((c) => c.id === id)).map((id) => ({ id }))];
}

/** `by`: -1 is one place earlier, 1 is one place later. */
export function moveCard(list: HomeCardSetting[], id: HomeCard, by: 1 | -1): HomeCardSetting[] {
  const from = list.findIndex((c) => c.id === id), to = from + by;
  if (from < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** As stored, with anything malformed dropped, to spread into settings: nothing when there's no choice saved. */
export function readHomeCards(v: unknown): { homeCards?: HomeCardSetting[] } {
  if (!Array.isArray(v)) return {};
  const list: HomeCardSetting[] = [];
  for (const x of v) {
    const id = HOME_CARDS.find((c) => c === (x as HomeCardSetting | null)?.id);
    if (id && !list.some((c) => c.id === id)) list.push({ id, ...((x as HomeCardSetting).hidden === true ? { hidden: true as const } : {}) });
  }
  return list.length ? { homeCards: list } : {};
}
