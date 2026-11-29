import { useState } from "react";
import { addTransfer, cardStatus, deleteTransfer, liveBalance, showToast, useTally, type Account } from "../data/store";
import { currencySymbol, formatMoney, parsePaise } from "../core/money";
import { Field, Sheet } from "./components";

const isoDay = (d: Date) => d.toLocaleDateString("en-CA");
const short = (d: Date) => d.toLocaleDateString([], { day: "numeric", month: "short" });

type Choice = "bill" | "all" | "other";

/**
 * Pay a credit card: the bill on its statement, everything owed on it so far (paying early, before the
 * next statement), or any amount. It's recorded as a transfer from your bank to the card, so the bank's
 * balance goes down, the card's comes down, and the bill drops off what's still to pay.
 */
export function PayCardSheet({ cardId, onClose }: { cardId: string | null; onClose: () => void }) {
  const s = useTally();
  const card = cardId ? s.accounts.find((a) => a.id === cardId && a.kind === "card") ?? null : null;
  const payers = s.accounts.filter((a) => a.kind === "bank" || a.kind === "cash");
  const [choice, setChoice] = useState<Choice>("bill");
  const [other, setOther] = useState("");
  const [fromId, setFromId] = useState("");
  const [date, setDate] = useState(isoDay(new Date()));
  const [seen, setSeen] = useState<Account | null>(null);

  const bill = card ? cardStatus(card, s) : null;
  const billed = bill?.overdue?.amount ?? bill?.due?.amount ?? 0;
  const owed = card ? Math.max(0, liveBalance(card, s)) : 0;
  if (card !== seen) {
    setSeen(card);
    if (card) {
      setChoice(billed > 0 ? "bill" : owed > 0 ? "all" : "other");
      setOther("");
      setFromId((card.payFrom && payers.some((a) => a.id === card.payFrom) ? card.payFrom : payers[0]?.id) ?? "");
      setDate(isoDay(new Date()));
    }
  }
  if (!card) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;

  const dueDate = bill?.overdue?.date ?? bill?.due?.date ?? null;
  const amount = choice === "bill" ? billed : choice === "all" ? owed : parsePaise(other) ?? 0;
  const from = payers.find((a) => a.id === fromId);
  const fromLeft = from ? liveBalance(from, s) - amount : 0;
  const early = owed - billed;

  const save = () => {
    if (!from || amount <= 0) return;
    const [y, m, d] = date.split("-").map(Number);
    const at = date === isoDay(new Date()) ? Date.now() : new Date(y, m - 1, d, 12).getTime();
    const t = addTransfer({ fromId: from.id, toId: card.id, amount, note: `${card.name} bill`, occurredAt: at });
    if (!t) return;
    const left = owed - amount;
    showToast(`Paid ${formatMoney(amount)} to ${card.name} from ${from.name}${left > 0 ? ` · ${formatMoney(left)} still on the card` : ""}`,
      () => deleteTransfer(t.id, false));
    onClose();
  };

  const options: { id: Choice; title: string; detail: string; value: number }[] = [
    ...(billed > 0 ? [{
      id: "bill" as const, title: bill?.overdue ? "The overdue bill" : "This bill", value: billed,
      detail: bill?.overdue ? `Was due ${short(bill.overdue.date)}` : `Due ${short(dueDate!)}`,
    }] : []),
    ...(owed > billed ? [{
      id: "all" as const, title: billed > 0 ? "Everything owed" : "Pay early", value: owed,
      detail: billed > 0
        ? `The bill and ${formatMoney(early)} spent since the statement, before it's billed`
        : `What you've spent since the statement, before it's billed on ${bill ? short(bill.nextStatement) : "the next statement"}`,
    }] : []),
  ];

  return (
    <Sheet open onClose={onClose} title={`Pay ${card.name}`}>
      {owed <= 0 && (
        <p className="small t-muted" style={{ margin: 0 }}>Nothing is owed on {card.name} right now. You can still pay an amount in advance.</p>
      )}
      <div className="col gap8" role="radiogroup" aria-label="How much to pay">
        {options.map((o) => (
          <label key={o.id} className={`pay-option${choice === o.id ? " on" : ""}`}>
            <input type="radio" name="pay-amount" checked={choice === o.id} onChange={() => setChoice(o.id)} />
            <span className="grow col" style={{ minWidth: 0 }}>
              <span className="t-strong small">{o.title}</span>
              <span className="tiny t-muted">{o.detail}</span>
            </span>
            <span className="t-strong num">{formatMoney(o.value)}</span>
          </label>
        ))}
        <label className={`pay-option${choice === "other" ? " on" : ""}`}>
          <input type="radio" name="pay-amount" checked={choice === "other"} onChange={() => setChoice("other")} />
          <span className="grow col">
            <span className="t-strong small">Another amount</span>
            <span className="tiny t-muted">Part of the bill, or more ahead of time</span>
          </span>
        </label>
        {choice === "other" && (
          <Field label={`Amount (${currencySymbol()})`}>
            <input type="text" inputMode="decimal" value={other} autoFocus onChange={(e) => setOther(e.target.value)} placeholder="0" />
          </Field>
        )}
      </div>

      <div className="row gap8">
        <Field label="Pay from">
          {payers.length ? (
            <select value={fromId} onChange={(e) => setFromId(e.target.value)}>
              {payers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          ) : <span className="small t-muted">Add a bank account in Accounts to pay from.</span>}
        </Field>
        <Field label="Paid on"><input type="date" value={date} max={isoDay(new Date())} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
      </div>

      {amount > 0 && from && (
        <div className="card small" style={{ background: "var(--surface-2)" }} aria-live="polite">
          {formatMoney(amount)} leaves {from.name}{from.tracked || from.kind === "cash" ? `, leaving ${formatMoney(fromLeft)}` : ""}.{" "}
          {amount >= owed && owed > 0 ? `${card.name} is paid off${amount > owed ? `, with ${formatMoney(amount - owed)} in your favour` : ""}.`
            : amount >= billed && billed > 0 ? `The bill is paid${owed - amount > 0 ? `; ${formatMoney(owed - amount)} spent since the statement goes on the next bill` : ""}.`
            : billed > 0 ? `${formatMoney(billed - amount)} of the bill is still to pay${dueDate ? ` by ${short(dueDate)}` : ""}.`
            : `${formatMoney(Math.max(0, owed - amount))} left on the card.`}
        </div>
      )}
      <button className="btn primary block" disabled={!from || amount <= 0} onClick={save}>Pay {amount > 0 ? formatMoney(amount) : ""}</button>
      <p className="t-muted tiny" style={{ margin: 0 }}>
        This records the payment in Tally. Pay the card itself as you normally do, from your bank app, UPI or the card's app.
      </p>
    </Sheet>
  );
}
