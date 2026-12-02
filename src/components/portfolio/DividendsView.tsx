"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { PortfolioView } from "@/hooks/usePortfolioView";
import { decimal, fmt } from "@/lib/format";
import { CHART_UI, SERIES } from "@/lib/portfolio/colors";
import { addDays, monthKey } from "@/lib/portfolio/dates";
import { useTheme } from "@/lib/theme";
import { EmptyState, Stat } from "./ui";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthLabel = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]}/${key.slice(2, 4)}`;
const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
/** Provento por ação costuma ter centavos de centavo (ex.: R$ 0,0215). */
const perShare = (v: number, c: "BRL" | "USD") =>
  `${c === "USD" ? "US$" : "R$"} ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: v < 1 ? 4 : 2 })}`;

export function DividendsView({ view }: { view: PortfolioView }) {
  const theme = useTheme();
  const ui = CHART_UI[theme];
  const { incomes, projection, totals, today } = view;
  const annual = projection.reduce((s, p) => s + p.annualBrl, 0);
  const cost = view.positions.reduce((s, p) => s + p.costBrl, 0);
  const [shown, setShown] = useState(20);

  // Últimos 24 meses, inclusive os que não tiveram proventos.
  const months = useMemo(() => {
    const keys: string[] = [];
    let d = `${today.slice(0, 7)}-01`;
    for (let i = 0; i < 24; i++) {
      keys.unshift(monthKey(d));
      d = addDays(`${monthKey(d)}-01`, -1);
    }
    const sums = new Map(keys.map((k) => [k, 0]));
    for (const e of incomes) if (sums.has(monthKey(e.date))) sums.set(monthKey(e.date), sums.get(monthKey(e.date))! + e.amountBrl);
    const first = keys.findIndex((k) => (sums.get(k) ?? 0) > 0);
    return keys.slice(Math.max(0, Math.min(first, 12))).map((k) => ({ month: k, value: sums.get(k) ?? 0 }));
  }, [incomes, today]);

  if (!incomes.length && !projection.length) {
    return (
      <EmptyState title="Nenhum provento ainda">
        Quando um ativo da carteira pagar dividendos, JCP ou rendimentos depois da sua compra, eles aparecem aqui automaticamente.
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Recebido em 12 meses" value={fmt.brl(totals.income12m)} detail={`Média de ${fmt.brl(totals.income12m / 12)} por mês`} />
        <Stat label="Recebido desde o início" value={fmt.brl(totals.incomeTotal)} detail={`${incomes.length} pagamentos`} />
        <Stat label="Estimativa próximos 12 meses" value={fmt.brl(annual)} detail="Repetindo o último ano de cada ativo" />
        <Stat label="Yield on cost (estimado)" value={cost ? `${decimal((annual / cost) * 100)}%` : "—"} detail="Proventos/ano ÷ valor aplicado" />
      </div>

      <section className="card p-4" aria-labelledby="prov-mes">
        <h3 id="prov-mes" className="text-sm font-semibold">Proventos por mês</h3>
        <p className="text-xs text-muted">Valores brutos pela data-ex (dividendos de ações americanas têm 30% de IR retido na fonte).</p>
        <div className="mt-3 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={months} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
              <CartesianGrid vertical={false} stroke={ui.grid} strokeDasharray="3 3" />
              <XAxis dataKey="month" tickFormatter={monthLabel} tick={{ fill: ui.axis, fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={16} />
              <YAxis tickFormatter={(v: number) => compact.format(v)} tick={{ fill: ui.axis, fontSize: 11 }} tickLine={false} axisLine={false} width={40} />
              <Tooltip
                cursor={{ fill: ui.grid, opacity: 0.5 }}
                content={({ active, payload }) => {
                  const p = payload?.[0]?.payload as { month: string; value: number } | undefined;
                  if (!active || !p) return null;
                  return (
                    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-pop">
                      <p className="font-medium">{monthLabel(p.month)}</p>
                      <p className="tnum">{fmt.brl(p.value)}</p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="value" fill={SERIES[theme][0]} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {projection.length > 0 && (
        <section className="card overflow-hidden" aria-labelledby="prov-ativo">
          <div className="px-4 pt-4 pb-2">
            <h3 id="prov-ativo" className="text-sm font-semibold">Por ativo (últimos 12 meses)</h3>
            <p className="text-xs text-muted">Pagamento por cota/ação e meses em que pagou. A estimativa usa a quantidade de hoje.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-y border-line">
                  <th className="px-4 py-2 text-left font-medium">Ativo</th>
                  <th className="px-3 py-2 text-right font-medium">Por ação (12m)</th>
                  <th className="px-3 py-2 text-right font-medium">Estimado/ano</th>
                  <th className="px-3 py-2 text-right font-medium">Dividend yield</th>
                  <th className="px-3 py-2 text-right font-medium">Yield on cost</th>
                  <th className="px-4 py-2 text-left font-medium">Meses</th>
                </tr>
              </thead>
              <tbody>
                {projection.map((p) => {
                  const pos = view.positions.find((x) => x.symbol === p.symbol);
                  return (
                    <tr key={p.symbol} className="border-b border-line last:border-0">
                      <td className="px-4 py-2.5 font-semibold">{p.ticker}</td>
                      <td className="tnum px-3 text-right">{perShare(p.perShare12m, pos?.currency ?? "BRL")}</td>
                      <td className="tnum px-3 text-right font-medium">{fmt.brl(p.annualBrl)}</td>
                      <td className="tnum px-3 text-right">{decimal(p.yieldPct)}%</td>
                      <td className="tnum px-3 text-right">{decimal(p.yieldOnCostPct)}%</td>
                      <td className="px-4">
                        <span className="flex gap-0.5" aria-label={`Pagou em ${p.months.map((m) => MONTHS[m - 1]).join(", ")}`}>
                          {MONTHS.map((m, i) => (
                            <span key={m} title={m} className={p.months.includes(i + 1) ? "h-3 w-2 rounded-sm bg-accent" : "h-3 w-2 rounded-sm bg-surface-2"} />
                          ))}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card overflow-hidden" aria-labelledby="prov-lista">
        <h3 id="prov-lista" className="px-4 pt-4 pb-2 text-sm font-semibold">Pagamentos recebidos</h3>
        <ul className="divide-y divide-line border-t border-line">
          {incomes.slice(0, shown).map((e, i) => (
            <li key={`${e.ticker}-${e.date}-${i}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="tnum w-20 shrink-0 text-xs text-muted">{e.date.split("-").reverse().join("/")}</span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{e.ticker}</span>
                <span className="ml-2 text-xs text-muted">{e.kind}{e.source === "manual" && " · manual"}</span>
                {e.perShare !== undefined && e.quantity !== undefined && (
                  <span className="tnum block text-xs text-muted">
                    {e.quantity.toLocaleString("pt-BR", { maximumFractionDigits: 4 })} × {perShare(e.perShare, e.currency)}
                  </span>
                )}
              </span>
              <span className="tnum font-medium text-up">{fmt.brl(e.amountBrl)}</span>
            </li>
          ))}
        </ul>
        {incomes.length > shown && (
          <button type="button" onClick={() => setShown((n) => n + 40)} className="w-full border-t border-line py-3 text-sm font-medium text-accent hover:bg-surface-2">
            Ver mais ({incomes.length - shown} restantes)
          </button>
        )}
      </section>
    </div>
  );
}
