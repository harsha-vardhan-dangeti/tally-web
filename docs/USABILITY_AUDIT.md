# Usability audit

Checked on 14 December 2026 against commit `fd9ec05`.

> This is how Tally was before Phase 1. For what has changed since, see the results in the [implementation plan](IMPLEMENTATION_PLAN.md).

**No real people took part.** This is a review of the screens and code, plus automated checks in a desktop browser. It can find likely problems, but not prove that people understand Tally. The [last section](#testing-with-real-people) describes how to find that out.

## Main findings

| # | Finding | Who it affects most | Priority |
|---|---|---|---|
| 1 | Safe to spend isn't explained, and ignores upcoming bills | Everyone with rent or EMIs | P0 |
| 2 | Smart add can save the wrong amount, and its result can't be corrected field by field | Everyone, especially new users | P0 |
| 3 | One-tap repeats don't work with the keyboard | People who don't use a mouse or touch | P1 |
| 4 | Text ignores the browser's text size setting | People with low vision | P1 |
| 5 | Tab can move out of an open sheet | Keyboard and screen reader users | P1 |
| 6 | Bank statement import is available only at the bottom of Settings | New users with past data | P1 |
| 7 | The landing page doesn't say how Tally works in steps, and has no FAQ | First-time visitors | P1 |
| 8 | The backup risk isn't mentioned when choosing to go without an account | Privacy-conscious users | P1 |
| 9 | Goals don't say how much to save each month | Savers | P2 |

## Steps for common tasks

Fewest taps from Home, counted from the code. Typing is listed separately, and phone file pickers aren't counted.

| Task | Taps | Typing |
|---|--:|---|
| Log a pinned repeat | 1 | – |
| Log an expense with Smart add | 2 (hold +, then Log) | One sentence |
| Log an expense with Quick add | 2–3 (+, category, Save) | Amount, on the keypad |
| Record income | 3 or more (+, Income, Save) | Amount |
| Set the budget during setup | 2 | Amount |
| Import a statement | 4 or more (Settings, Import, choose, Add) | – |
| Back up | 2 (Settings, the backup button) | – |

Logging is already short enough. The "under 3 seconds" goal was not timed with people.

## Hard to find

- **Smart add** is behind holding the + button, or "Type, speak or scan" inside Quick add.
- **Scan a receipt** is inside Smart add.
- **Import bank statement** is in Settings, under "Your data".
- **Hold actions** on repeats are explained only by a short "Hold to edit".
- **Swipes** in Quick add change the category or save and continue. Buttons do the same, so nothing is lost by missing them.
- **Rules**, which teach Tally a category, are in Settings.

## Confusing terms

| Term | Why it may confuse | Suggestion |
|---|---|---|
| Safe to spend today | It sounds like a promise, but leaves out bills and cash | Add "How is this calculated?" |
| Left this month | Budget left, not money in the bank | "Budget left" |
| Left over (This month) | Income minus spending; close to "Left this month" | "Income minus spending" |
| At this pace | It's a projection, and misleads after a large bill | Say it's an estimate, and leave fixed bills out |
| Net worth | Financial term | Keep, with a one-line explanation |
| Smart add | Doesn't say what it does | "Type or scan", with the name kept in help |

## Simple and advanced together

Home starts with one figure and the repeats, and advanced features sit in Plan, Accounts and Reports. That split works. The risk is Home itself, which can show six cards of similar weight below the main figure. Letting people hide or reorder cards would help more than removing features.

## Accessibility

Checked with axe-core (WCAG 2.2 AA rules) at 390 px, light and dark, and with a keyboard.

| Check | Result |
|---|---|
| Colour contrast | No failures on any tab |
| Landing and privacy pages | No failures |
| Names of progress bars | 6 missing: Home 1, Accounts 1, Plan 4 |
| Spoken name differs from the visible label | 3: the main figure on Home, an income row in Activity, a Pay button in Accounts |
| Enter on a one-tap repeat | Does nothing |
| Enter on an expense | Opens it. Space doesn't |
| Tab inside an open sheet | Leaves the sheet after its last control |
| Text size doubled in the browser | Text stays the same size |
| Controls under 44 px | Home 7 of 26, Plan 7 of 22, Activity 4 of 68, Accounts 4 of 16, Reports 3 of 13 |
| Controls under 24 px | None |

Passing an automated check doesn't make an app accessible. A screen reader test is still needed.

## Screen sizes

Every tab fitted without sideways scrolling at 320, 375, 390, 430, 768, 1024, 1440 and 1920 px, and on a phone turned sideways. The installed app can't turn sideways, because it's locked to portrait.

## Suggested palette

Keep Tally's current colours, which pass every contrast check. The requirements' palette was checked for text against its own backgrounds; normal text needs 4.5:

| Colour | On white | On the page colour | On the dark surface |
|---|--:|--:|--:|
| Positive `#16805C` | 4.91 | 4.57 | **3.29** |
| Warning `#D97706` | **3.19** | **2.96** | 5.07 |
| Negative `#DC2626` | 4.83 | **4.49** | **3.35** |
| Secondary text `#647067` | 5.18 | 4.82 | **3.12** |

It would need different shades for dark mode and for warning text.

## Testing with real people

Five to eight people would show the main problems. Include a student, someone with a salary and EMIs, a freelancer, someone who rarely uses apps, and someone who uses a screen reader.

Ask each person to do these without help, using made-up amounts:

1. Start using Tally and say what the main figure means.
2. Log lunch, then correct its amount.
3. Add rent due on the 5th and say what changed.
4. Split a dinner with two friends.
5. Find out how to keep a copy of their data.

Record whether they finish, where they hesitate and what they expected. Don't collect their real finances.
