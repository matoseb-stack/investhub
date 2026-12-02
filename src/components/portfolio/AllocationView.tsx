"use client";

import { useEffect, useMemo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { PortfolioView } from "@/hooks/usePortfolioView";
import { decimal, fmt } from "@/lib/format";
import { rebalance } from "@/lib/portfolio/calc";
import { CHART_UI, classHex, classVar } from "@/lib/portfolio/colors";
import { portfolioActions } from "@/lib/portfolio/store";
import { CLASS_LABEL, CLASS_ORDER, type ClassKey } from "@/lib/portfolio/types";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { parseNumber } from "./EntryForms";
import { EmptyState, ErrorText, inputClass, PrimaryButton } from "./ui";

export function AllocationView({ view }: { view: PortfolioView }) {
  const theme = useTheme();
  const slices = view.allocation;
  const total = view.totals.total;
  // Fatias na ordem fixa das classes (cores validadas para fatias vizinhas).
  const pie = useMemo(() => CLASS_ORDER.map((k) => slices.find((s) => s.key === k)).filter((s) => s && s.valueBrl > 0) as typeof slices, [slices]);
  const assets = useMemo(
    () =>
      [
        ...view.positions.map((p) => ({ id: p.symbol, label: p.ticker, key: p.assetClass as ClassKey, value: p.valueBrl })),
        ...view.fixed.filter((f) => f.active).map((f) => ({ id: f.fi.id, label: f.fi.name, key: "renda_fixa" as ClassKey, value: f.valueBrl })),
      ].sort((a, b) => b.value - a.value),
    [view.positions, view.fixed],
  );

  if (!total) return <EmptyState title="Sem posições abertas">Cadastre seus ativos para ver a alocação da carteira.</EmptyState>;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-4" aria-labelledby="aloc-classe">
          <h3 id="aloc-classe" className="text-sm font-semibold">Por classe</h3>
          <div className="mt-2 grid items-center gap-4 sm:grid-cols-[200px_1fr]">
            <div className="relative mx-auto size-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pie} dataKey="valueBrl" nameKey="key" innerRadius="62%" outerRadius="100%" startAngle={90} endAngle={-270} stroke={CHART_UI[theme].surface} strokeWidth={2} isAnimationActive={false}>
                    {pie.map((s) => (
                      <Cell key={s.key} fill={classHex(s.key, theme)} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      const s = payload?.[0]?.payload as (typeof pie)[number] | undefined;
                      if (!active || !s) return null;
                      return (
                        <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-pop">
                          <p className="font-medium">{CLASS_LABEL[s.key]}</p>
                          <p className="tnum">{fmt.brl(s.valueBrl)} · {decimal(s.pct)}%</p>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xs text-muted">Total</span>
                <span className="tnum text-sm font-semibold">{fmt.brl(total)}</span>
              </div>
            </div>
            <ul className="flex flex-col gap-2">
              {slices.map((s) => (
                <li key={s.key} className="flex items-center gap-2 text-sm">
                  <span className="size-2.5 shrink-0 rounded-sm" style={{ background: classVar(s.key) }} aria-hidden />
                  <span className="flex-1">{CLASS_LABEL[s.key]}</span>
                  <span className="tnum font-medium">{decimal(s.pct)}%</span>
                  {s.targetPct !== null && <span className="tnum w-20 text-right text-xs text-muted">meta {decimal(s.targetPct)}%</span>}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="card p-4" aria-labelledby="aloc-ativo">
          <h3 id="aloc-ativo" className="text-sm font-semibold">Por ativo</h3>
          <ul className="mt-3 flex max-h-72 flex-col gap-2.5 overflow-y-auto pr-1">
            {assets.map((a) => {
              const pct = (a.value / total) * 100;
              return (
                <li key={a.id} className="text-sm">
                  <div className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{a.label}</span>
                    <span className="tnum text-xs text-muted">{fmt.brl(a.value)}</span>
                    <span className="tnum w-14 text-right font-medium">{decimal(pct)}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(pct, 0.5)}%`, background: classVar(a.key) }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <TargetsEditor view={view} />
    </div>
  );
}

function TargetsEditor({ view }: { view: PortfolioView }) {
  const saved = useMemo(() => new Map(view.allocation.filter((s) => s.targetPct !== null).map((s) => [s.key, s.targetPct!])), [view.allocation]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [contribution, setContribution] = useState("1000");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    setValues(Object.fromEntries(CLASS_ORDER.map((k) => [k, saved.has(k) ? decimal(saved.get(k)!).replace(",00", "") : ""])));
  }, [saved]);

  const sum = CLASS_ORDER.reduce((s, k) => s + (parseNumber(values[k] ?? "") || 0), 0);
  const suggestions = rebalance(view.allocation, parseNumber(contribution) || 0);
  const current = new Map(view.allocation.map((s) => [s.key, s]));

  async function save() {
    setError(null);
    setOk(false);
    if (sum > 0 && Math.abs(sum - 100) > 0.01) return setError(`As metas somam ${decimal(sum)}%. Ajuste para 100%.`);
    setBusy(true);
    try {
      await portfolioActions.setTargets(
        CLASS_ORDER.filter((k) => (parseNumber(values[k] ?? "") || 0) > 0).map((k) => ({ key: k, target_pct: parseNumber(values[k]) })),
      );
      setOk(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar as metas.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="card flex flex-col gap-3 p-4" aria-labelledby="metas">
        <div>
          <h3 id="metas" className="text-sm font-semibold">Metas de alocação</h3>
          <p className="text-xs text-muted">Defina quanto da carteira quer em cada classe (total de 100%).</p>
        </div>
        <ul className="flex flex-col gap-2">
          {CLASS_ORDER.map((k) => {
            const now = current.get(k)?.pct ?? 0;
            const target = parseNumber(values[k] ?? "");
            return (
              <li key={k} className="flex items-center gap-3 text-sm">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: classVar(k) }} aria-hidden />
                <label htmlFor={`meta-${k}`} className="flex-1">{CLASS_LABEL[k]}</label>
                <span className="tnum hidden w-24 text-right text-xs whitespace-nowrap text-muted sm:inline">hoje {decimal(now)}%</span>
                <span className="relative w-24">
                  <input
                    id={`meta-${k}`}
                    inputMode="decimal"
                    className={cn(inputClass, "pr-7 text-right")}
                    value={values[k] ?? ""}
                    placeholder="0"
                    onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))}
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-subtle">%</span>
                </span>
                <span className={cn("tnum w-14 text-right text-xs", !(target > 0) ? "text-subtle" : now - target > 0.5 ? "text-warn" : now - target < -0.5 ? "text-accent" : "text-up")}>
                  {target > 0 ? `${now - target >= 0 ? "+" : ""}${decimal(now - target)}` : "—"}
                </span>
              </li>
            );
          })}
        </ul>
        <p className={cn("tnum text-sm", Math.abs(sum - 100) < 0.01 ? "text-up" : "text-muted")}>Soma das metas: {decimal(sum)}%</p>
        <ErrorText>{error}</ErrorText>
        {ok && <p role="status" className="text-sm text-up">Metas salvas.</p>}
        <PrimaryButton type="button" onClick={save} busy={busy} className="self-start">
          Salvar metas
        </PrimaryButton>
      </section>

      <section className="card flex flex-col gap-3 p-4" aria-labelledby="rebal">
        <div>
          <h3 id="rebal" className="text-sm font-semibold">Onde aportar</h3>
          <p className="text-xs text-muted">Distribui o próximo aporte entre as classes abaixo da meta, sem precisar vender nada.</p>
        </div>
        <label className="flex items-center gap-3 text-sm">
          <span className="text-muted">Valor do aporte (R$)</span>
          <input inputMode="decimal" className={cn(inputClass, "w-36 text-right")} value={contribution} onChange={(e) => setContribution(e.target.value)} />
        </label>
        {!saved.size ? (
          <p className="text-sm text-muted">Salve suas metas para ver a sugestão.</p>
        ) : suggestions.length ? (
          <ul className="flex flex-col gap-2">
            {suggestions.map((s) => (
              <li key={s.key} className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm">
                <span className="size-2.5 rounded-sm" style={{ background: classVar(s.key) }} aria-hidden />
                <span className="flex-1">{CLASS_LABEL[s.key]}</span>
                <span className="tnum font-semibold">{fmt.brl(s.amountBrl)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-up">A carteira já está nas metas. Aporte na proporção das metas.</p>
        )}
        <p className="text-xs text-subtle">Sugestão matemática pelas suas metas. Não é recomendação de investimento.</p>
      </section>
    </div>
  );
}
