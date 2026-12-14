import { ArrowUpRight, CalendarDays, CreditCard, Users } from "lucide-react";
import { useState } from "react";
import { localDate } from "../../../entities/workspace/lib/notifications";
import type { PaymentRecord } from "../../../entities/workspace/model/types";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import { Metric, PageHeading } from "../../../shared/ui";

const rubles = (amount: number) => amount.toLocaleString("ru-RU", { style: "currency", currency: "RUB" });

const paymentDate = (payment: PaymentRecord) => payment.paidAt ? localDate(new Date(payment.paidAt)) : payment.date;

export function ReportsPage() {
  const { data, summary, enabledSections } = useWorkspace();
  const [month, setMonth] = useState("");
  const paymentsVisible = enabledSections.includes("payments");
  const payments = (data?.payments ?? []).filter(item => !item.checkout?.test && item.status === "paid" && paymentDate(item).startsWith(month));
  const revenue = payments.reduce((sum, item) => sum + item.amount, 0);
  const sessions = (data?.schedule ?? []).filter(item => item.date.startsWith(month));
  const byDate = new Map<string, number>();
  for (const payment of payments) {
    const date = paymentDate(payment);
    byDate.set(date, (byDate.get(date) ?? 0) + payment.amount);
  }
  const rows = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b));
  const max = Math.max(1, ...byDate.values());
  return <>
    <PageHeading eyebrow="КАРТИНА БИЗНЕСА" title="Отчёты" action={<label>Месяц <input type="month" value={month} onChange={event => setMonth(event.target.value)} /></label>} />
    <div className="metrics-grid report-metrics">
      {paymentsVisible && <Metric icon={ArrowUpRight} label="Выручка" value={rubles(revenue)} delta={`Оплат: ${payments.length}`} trend="neutral" tint="green" />}
      {enabledSections.includes("clients") && <Metric icon={Users} label="Клиенты" value={String(summary?.total_clients ?? data?.clients.length ?? 0)} delta="За всё время" trend="neutral" tint="purple" />}
      {enabledSections.includes("schedule") && <Metric icon={CalendarDays} label="Записи" value={String(sessions.length)} delta={`Завершено: ${sessions.filter(item => item.status === "done").length}`} trend="neutral" tint="blue" />}
      {paymentsVisible && <Metric icon={CreditCard} label="Средний чек" value={rubles(payments.length ? revenue / payments.length : 0)} delta="Оплаченные платежи" trend="neutral" tint="amber" />}
    </div>
    {paymentsVisible && <section className="panel settings-panel">
      <h2>Поступления по дням</h2>
      {rows.length ? rows.map(([date, amount]) => <div className="setting-row" key={date}>
        <time>{date}</time><meter min={0} max={max} value={amount} aria-label={`Поступления за ${date}`} /><b>{rubles(amount)}</b>
      </div>) : <p className="empty-state">За этот период нет оплаченных платежей.</p>}
    </section>}
  </>;
}
