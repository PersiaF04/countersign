// What a signed client link may read (#533): exactly the fields the client's messaging view shows, nothing
// the reviewer works from. Alert titles and details ("possible fake supplier email"), cant-tell notes, the
// full figure list and the engine output stay on the desk: a forwarded or leaked link must not tell the
// person holding it what the firm suspects.
import type { Alert } from "./deal";
import type { Case } from "./cases";

const heldPayment = (a: Alert): Alert => ({
  id: a.id,
  severity: "",
  title: "",
  detail: "",
  payment_held: true,
  ...(a.amount && { amount: a.amount }),
  ...(typeof a.invoice === "string" && { invoice: a.invoice }),
  ...(typeof a.due === "string" && { due: a.due }),
});

export function clientCase(c: Case): Case {
  const ids = c.verdict.figures as unknown as string[];
  return {
    id: c.id,
    kind: c.kind,
    client: c.client,
    title: c.title,
    ask: { text: c.ask.text, when: c.ask.when },
    ...(c.due && { due: c.due }),
    status: "needs-review",
    verdict: { answer: c.verdict.answer, headline: c.verdict.headline, conditions: c.verdict.conditions, figures: c.verdict.figures },
    alerts: c.alerts.filter((a) => a.payment_held === true).map(heldPayment),
    figures: c.figures.filter((f) => ids.includes(f.id)),
    cantTell: [],
    ...(c.question && { question: c.question }),
    atRisk: 0,
    modules: {},
    raw: undefined,
  };
}
