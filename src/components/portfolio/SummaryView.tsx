"use client";

import { useMemo } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { PortfolioView } from "@/hooks/usePortfolioView";
import { fmt, signedBrl } from "@/lib/format";
import { CHART_UI, classVar, SERIES } from "@/lib/portfolio/colors";
import { CLASS_LABEL } from "@/lib/portfolio/types";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Stat, toneOf } from "./ui";

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;

export function SummaryView({ view, onSeeAssets }: { view: PortfolioView; onSeeAssets: () => void }) {
  const { totals, perf, allocation, positions, fixed } = view;
  const pctOfCdi = perf && perf.cdiTotal > 0.05 ? (perf.total / perf.cdiTotal) * 100 : null;
  const top = useMemo(
    () =>
      [
        ...positions.map((p) => ({ id: p.symbol, label: p.ticker, sub: CLASS_LABEL[p.assetClass], value: p.valueBrl, pnlPct: p.pnlPct })),
        ...fixed.filter((f) => f.active).map((f) => ({ id: f.fi.id, label: f.fi.name, sub: "Renda fixa", value: f.valueBrl, pnlPct: f.pnlPct })),
      ]
        .sort((a, b) => b.value - a.value)
        .slice(0, 6),
    [positions, fixed],
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="col-span-2 lg:col-span-1">
          <Stat
            label="Patrimônio"
            value={fmt.brl(totals.total)}
            detail={
              <span className={cn("tnum", totals.dayChange > 0 ? "text-up" : totals.dayChange < 0 ? "text-down" : "")}>
                Hoje {signedBrl(totals.dayChange)} ({fmt.pct(totals.dayChangePct)})
              </span>
            }
          />
        </div>
        <Stat label="Valor aplicado" value={fmt.brl(totals.cost)} detail="Custo das posições abertas" />
        <Stat
          label="Lucro não realizado"
          value={signedBrl(totals.unrealized)}
          tone={toneOf(totals.unrealized)}
          detail={<span className="tnum">{fmt.pct(totals.unrealizedPct)} sobre o aplicado</span>}
        />
        <Stat
          label="Rentabilidade"
          value={perf ? fmt.pct(perf.total) : "—"}
          tone={perf ? toneOf(perf.total) : undefined}
          detail={perf ? <span className="tnum">CDI {fmt.pct(perf.cdiTotal)}{pctOfCdi !== null && ` · ${Math.round(pctOfCdi)}% do CDI`}</span> : "Desde o 1º lançamento"}
        />
        <Stat label="Proventos (12 meses)" value={fmt.brl(totals.income12m)} detail={<span className="tnum">Lucro realizado {signedBrl(totals.realized)}</span>} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <section className="card p-4" aria-labelledby="evolucao">
          <h3 id="evolucao" className="text-sm font-semibold">Evolução do patrimônio</h3>
          <p className="text-xs text-muted">Patrimônio no fim de cada dia comparado com o total aplicado.</p>
          <EvolutionChart view={view} />
        </section>

        <section className="card flex flex-col gap-4 p-4" aria-labelledby="composicao">
          <div>
            <h3 id="composicao" className="text-sm font-semibold">Composição</h3>
            <p className="text-xs text-muted">Por classe de ativo</p>
          </div>
          <div className="flex h-3 overflow-hidden rounded-full bg-surface-2" role="img" aria-label="Composição da carteira por classe">
            {allocation
              .filter((s) => s.pct > 0)
              .map((s) => (
                <span key={s.key} style={{ width: `${s.pct}%`, background: classVar(s.key) }} className="h-full border-r-2 border-surface last:border-r-0" />
              ))}
          </div>
          <ul className="flex flex-col gap-2">
            {allocation
              .filter((s) => s.valueBrl > 0)
              .map((s) => (
                <li key={s.key} className="flex items-center gap-2 text-sm">
                  <span className="size-2.5 shrink-0 rounded-sm" style={{ background: classVar(s.key) }} aria-hidden />
                  <span className="flex-1">{CLASS_LABEL[s.key]}</span>
                  <span className="tnum text-muted">{fmt.brl(s.valueBrl)}</span>
                  <span className="tnum w-14 text-right font-medium">{fmt.rate(s.pct, 1)}</span>
                </li>
              ))}
          </ul>
          <div className="border-t border-line pt-3">
            <p className="mb-2 text-xs font-medium text-muted">Maiores posições</p>
            <ul className="flex flex-col gap-2">
              {top.map((t) => (
                <li key={t.id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium">{t.label}</span>
                  <span className="tnum text-muted">{fmt.brl(t.value)}</span>
                  <span className={cn("tnum w-16 text-right text-xs font-semibold", t.pnlPct >= 0 ? "text-up" : "text-down")}>{fmt.pct(t.pnlPct)}</span>
                </li>
              ))}
            </ul>
            <button type="button" onClick={onSeeAssets} className="mt-3 text-sm font-medium text-accent hover:underline">
              Ver todos os ativos
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function EvolutionChart({ view }: { view: PortfolioView }) {
  const theme = useTheme();
  const ui = CHART_UI[theme];
  const [valueColor, investedColor] = [SERIES[theme][0], SERIES[theme][1]];
  const data = useMemo(() => {
    const pts = view.perf?.points ?? [];
    // No máximo ~250 pontos no gráfico (um por semana em históricos longos).
    const step = Math.max(1, Math.ceil(pts.length / 250));
    return pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  }, [view.perf]);
  if (data.length < 2) return <p className="flex h-56 items-center justify-center text-sm text-muted">O gráfico aparece a partir do segundo dia de carteira.</p>;
  return (
    <>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: valueColor }} />Patrimônio</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded border-t-2 border-dashed" style={{ borderColor: investedColor }} />Valor aplicado</span>
      </div>
      <div className="mt-2 h-56 sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="evo-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={valueColor} stopOpacity={0.18} />
                <stop offset="100%" stopColor={valueColor} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={ui.grid} strokeDasharray="3 3" />
            <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: ui.axis, fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={40} />
            <YAxis tickFormatter={(v: number) => compact.format(v)} tick={{ fill: ui.axis, fontSize: 11 }} tickLine={false} axisLine={false} width={44} />
            <Tooltip
              cursor={{ stroke: ui.axis, strokeDasharray: "3 3" }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
                if (!active || !p) return null;
                return (
                  <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-pop">
                    <p className="font-medium">{shortDate(p.date)}</p>
                    <p className="tnum">Patrimônio: {fmt.brl(p.value)}</p>
                    <p className="tnum text-muted">Aplicado: {fmt.brl(p.invested)}</p>
                  </div>
                );
              }}
            />
            <Area type="monotone" dataKey="invested" stroke={investedColor} strokeWidth={2} strokeDasharray="5 4" fill="none" isAnimationActive={false} dot={false} />
            <Area type="monotone" dataKey="value" stroke={valueColor} strokeWidth={2} fill="url(#evo-fill)" isAnimationActive={false} dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}
