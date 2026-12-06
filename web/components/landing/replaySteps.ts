import type { Deal } from "../../lib/deal";

export type ReplayStep = { title: string; note: string; pence?: number; alert?: boolean };

type Inbox = { imported: unknown[]; needs_person: unknown[] };

/** The agent run's nine steps (same titles as AgentRun), each with a result read from deal.json. */
export function replaySteps(deal: Deal): ReplayStep[] {
  const fig = (id: string) => deal.figures.find((f) => f.id === id);
  const inbox = (deal as Deal & { inbox?: Inbox }).inbox;
  const files = (inbox?.imported.length ?? 0) + (inbox?.needs_person.length ?? 0);
  const alert = deal.alerts[0];
  const { offer } = deal;
  return [
    { title: "Read client files", note: `${files} files read, ${inbox?.needs_person.length ?? 0} passed to a person` },
    { title: "Extract offer terms", note: `${offer.kg_per_month.toLocaleString("en-GB")} kg a month, ${offer.payment_days}-day terms, ${offer.months} months` },
    { title: "Check supplier emails", note: `${String(alert.invoice)} held: supplier bank details "changed"`, pence: alert.amount?.pence, alert: true },
    { title: "Rebuild cash from the bank", note: fig("bank.close_30nov")?.label ?? "", pence: fig("bank.close_30nov")?.pence },
    { title: "Forecast the deal", note: fig("cash.low.with_deal")?.label ?? "", pence: deal.series.low_point.pence },
    { title: "Verdict", note: "Yes, only if the buyer pays in 30 days or cash is raised first, and the price can be reviewed" },
    { title: "Draft reply to client", note: "Reply drafted for reviewer" },
    { title: "Figure checker", note: "Draft figures checked against the books" },
    { title: "Reviewer sign-off", note: "Waiting for reviewer" },
  ];
}
