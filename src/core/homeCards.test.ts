import { describe, expect, it } from "vitest";
import { HOME_CARDS, homeCards, moveCard, readHomeCards } from "./homeCards";

describe("Home's cards", () => {
  it("are all shown in the usual order until someone changes them", () => {
    expect(homeCards(undefined)).toEqual(HOME_CARDS.map((id) => ({ id })));
  });

  it("keep the chosen order and what's hidden, with cards added by a later version at the end", () => {
    const saved = [{ id: "recent" as const }, { id: "worth" as const, hidden: true as const }];
    expect(homeCards(saved).slice(0, 2)).toEqual(saved);
    expect(homeCards(saved)).toHaveLength(HOME_CARDS.length);
    expect(new Set(homeCards(saved).map((c) => c.id)).size).toBe(HOME_CARDS.length);
  });

  it("move one place at a time and stop at the ends", () => {
    const list = homeCards(undefined), first = list[0].id, second = list[1].id;
    expect(moveCard(list, first, 1).slice(0, 2).map((c) => c.id)).toEqual([second, first]);
    expect(moveCard(list, first, -1)).toEqual(list);
    expect(moveCard(list, list[list.length - 1].id, 1)).toEqual(list);
  });

  it("ignore anything malformed in what was saved", () => {
    expect(readHomeCards(undefined)).toEqual({});
    expect(readHomeCards("recent")).toEqual({});
    expect(readHomeCards([{ id: "nope" }, null, 4])).toEqual({});
    expect(readHomeCards([{ id: "recent", hidden: "yes" }, { id: "recent" }, { id: "worth", hidden: true, extra: 1 }]))
      .toEqual({ homeCards: [{ id: "recent" }, { id: "worth", hidden: true }] });
  });
});
