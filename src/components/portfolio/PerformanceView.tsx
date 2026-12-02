"use client";

import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { PortfolioView } from "@/hooks/usePortfolioView";
import { fmt } from "@/lib/format";
import type { PerformancePoint } from "@/lib/portfolio/calc";
import { CHART_UI, SERIES } from "@/lib/portfolio/colors";
import { addDays } from "@/lib/portfolio/dates";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { EmptyState, Segmented } from "./ui";

type Range = "12m" | "ano" | "tudo";
const LINES = [
  { key: "portfolio", label: "Carteira", slot: 0 },
  { key: "cdi", label: "CDI", slot: 1 },
  { key: "ibov", label: "Ibovespa", slot: 2 },
  { key: "ipca", label: "IPCA", slot: 3 },
] as const;
type LineKey = (typeof LINES)[number]["key"];
const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;

/** Rebase das curvas acumuladas para começar em 0% no início do período. */
function rebase(points: PerformancePoint[], from: string) {
  const slice = points.filter((p) => p.date >= from);
  const base = points.filter((p) => p.date < from).at(-1) ?? slice[0];
  if (!base) return [];
  const r = (v: number, b: number) => ((1 + v / 100) / (1 + b / 100) - 1) * 100;
  return slice.map((p) => ({ date: p.date, portfolio: r(p.portfolio, base.portfolio), cdi: r(p.cdi, base.cdi), ibov: r(p.ibov, base.ibov), ipca: r(p.ipca, base.ipca) }));
}

export function PerformanceView({ view }: { view: PortfolioView }) {
  const theme = useTheme();
  const ui = CHART_UI[theme];
  const [range, setRange] = useState<Range>("tudo");
  const perf = view.perf;

  const data = useMemo(() => {
    if (!perf) return [];
    const from = range === "12m" ? addDays(view.today, -365) : range === "ano" ? `${view.today.slice(0, 4)}-01-01` : perf.points[0].date;
    const pts = rebase(perf.points, from);
    const step = Math.max(1, Math.ceil(pts.length / 300));
    return pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  }, [perf, range, view.today]);

  const years = useMemo(() => {
    if (!perf) return [];
    const byYear = new Map<string, { months: (number | null)[]; cdi: number[]; p: number[] }>();
    for (const m of perf.monthly) {
      const y = m.month.slice(0, 4);
      const row = byYear.get(y) ?? { months: Array<number | null>(12).fill(null), cdi: [] as number[], p: [] as number[] };
      row.months[Number(m.month.slice(5, 7)) - 1] = m.portfolio;
      row.p.push(m.portfolio);
      row.cdi.push(m.cdi);
      byYear.set(y, row);
    }
    const prod = (xs: number[]) => (xs.reduce((a, r) => a * (1 + r / 100), 1) - 1) * 100;
    return [...byYear].map(([year, r]) => ({ year, months: r.months, total: prod(r.p), cdi: prod(r.cdi) })).reverse();
  }, [perf]);

  if (!perf || perf.points.length < 2) {
    return <EmptyState title="Rentabilidade ainda indisponível">Ela aparece a partir do segundo dia útil depois do primeiro lançamento.</EmptyState>;
  }
  const last = data.at(-1);
  const colors = SERIES[theme];

  return (
    <div className="flex flex-col gap-5">
      <section className="card p-4" aria-labelledby="rent-title">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="flex-1">
            <h3 id="rent-title" className="text-sm font-semibold">Rentabilidade acumulada</h3>
            <p className="text-xs text-muted">Retorno por cotas: aportes e resgates não distorcem o resultado. Proventos contam como ganho.</p>
          </div>
          <Segmented
            label="Período"
            value={range}
            onChange={setRange}
            options={[
              { id: "12m", label: "12 meses" },
              { id: "ano", label: "No ano" },
              { id: "tudo", label: "Desde o início" },
            ]}
          />
        </div>
        {/* Legenda com o valor final de cada curva (identidade não depende só da cor). */}
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {LINES.map((l) => (
            <li key={l.key} className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2">
              <span className={cn("h-0.5 w-4 shrink-0 rounded", l.key !== "portfolio" && "opacity-90")} style={{ background: colors[l.slot] }} aria-hidden />
              <span className="flex-1 text-xs text-muted">{l.label}</span>
              <span className={cn("tnum text-sm font-semibold", (last?.[l.key] ?? 0) >= 0 ? "text-fg" : "text-down")}>{last ? fmt.pct(last[l.key]) : "—"}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 h-64 sm:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={ui.grid} strokeDasharray="3 3" />
              <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: ui.axis, fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={40} />
              <YAxis tickFormatter={(v: number) => `${Math.round(v)}%`} tick={{ fill: ui.axis, fontSize: 11 }} tickLine={false} axisLine={false} width={42} />
              <Tooltip
                cursor={{ stroke: ui.axis, strokeDasharray: "3 3" }}
                content={({ active, payload }) => {
                  const p = payload?.[0]?.payload as Record<LineKey, number> & { date: string } | undefined;
                  if (!active || !p) return null;
                  return (
                    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-pop">
                      <p className="mb-1 font-medium">{shortDate(p.date)}</p>
                      {LINES.map((l) => (
                        <p key={l.key} className="tnum flex items-center gap-2">
                          <span className="h-0.5 w-3 rounded" style={{ background: colors[l.slot] }} />
                          <span className="w-16 text-muted">{l.label}</span>
                          {fmt.pct(p[l.key])}
                        </p>
                      ))}
                    </div>
                  );
                }}
              />
              {LINES.slice(1).map((l) => (
                <Line key={l.key} type="monotone" dataKey={l.key} stroke={colors[l.slot]} strokeWidth={1.5} dot={false} isAnimationActive={false} />
              ))}
              <Line type="monotone" dataKey="portfolio" stroke={colors[0]} strokeWidth={2.5} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="card overflow-hidden" aria-labelledby="mensal-title">
        <div className="px-4 pt-4 pb-2">
          <h3 id="mensal-title" className="text-sm font-semibold">Rentabilidade mês a mês</h3>
          <p className="text-xs text-muted">Carteira por mês, total do ano e o CDI do ano para comparar.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-xs">
            <thead className="text-muted">
              <tr className="border-y border-line">
                <th className="px-4 py-2 text-left font-medium">Ano</th>
                {MONTHS.map((m) => (
                  <th key={m} className="px-2 py-2 text-right font-medium">{m}</th>
                ))}
                <th className="px-2 py-2 text-right font-semibold text-fg">Ano</th>
                <th className="px-4 py-2 text-right font-medium">CDI</th>
              </tr>
            </thead>
            <tbody>
              {years.map((y) => (
                <tr key={y.year} className="border-b border-line last:border-0">
                  <td className="px-4 py-2 font-semibold">{y.year}</td>
                  {y.months.map((v, i) => (
                    <td key={i} className={cn("tnum px-2 py-2 text-right", v === null ? "text-subtle" : v >= 0 ? "text-up" : "text-down")}>
                      {v === null ? "—" : fmt.pct(v).replace("+", "")}
                    </td>
                  ))}
                  <td className={cn("tnum px-2 py-2 text-right font-semibold", y.total >= 0 ? "text-up" : "text-down")}>{fmt.pct(y.total)}</td>
                  <td className="tnum px-4 py-2 text-right text-muted">{fmt.pct(y.cdi)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric label="Desde o início" value={perf.total} sub={`CDI ${fmt.pct(perf.cdiTotal)}`} />
        <Metric label="Últimos 12 meses" value={perf.last12m} sub={perf.cdi12m !== null ? `CDI ${fmt.pct(perf.cdi12m)}` : "Carteira com menos de 1 ano"} />
        <Metric label="% do CDI (início)" value={perf.cdiTotal > 0.05 ? (perf.total / perf.cdiTotal) * 100 : null} percentOf />
        <Metric label="Ibovespa no período" value={perf.points.at(-1)?.ibov ?? null} sub="Mesmo intervalo da carteira" />
      </div>
    </div>
  );
}

function Metric({ label, value, sub, percentOf }: { label: string; value: number | null; sub?: string; percentOf?: boolean }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className={cn("tnum mt-1 text-xl font-semibold", value !== null && !percentOf && (value >= 0 ? "text-up" : "text-down"))}>
        {value === null ? "—" : percentOf ? `${Math.round(value)}%` : fmt.pct(value)}
      </p>
      {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
    </div>
  );
}
