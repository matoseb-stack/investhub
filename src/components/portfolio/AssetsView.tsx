"use client";

import type { PortfolioView } from "@/hooks/usePortfolioView";
import { decimal, fmt, money, signedBrl } from "@/lib/format";
import type { Position, FixedIncomePosition } from "@/lib/portfolio/calc";
import { classVar } from "@/lib/portfolio/colors";
import { CLASS_LABEL, CLASS_ORDER, INDEXER_LABEL, KIND_LABEL, type AssetClass } from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";

const qty = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 8 });
const date = (iso?: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const Pnl = ({ brl, pct }: { brl: number; pct: number }) => (
  <span className={cn("tnum", brl >= 0 ? "text-up" : "text-down")}>
    {signedBrl(brl)}
    <span className="ml-1 text-xs">({fmt.pct(pct)})</span>
  </span>
);

export function AssetsView({ view, onEditFixed }: { view: PortfolioView; onEditFixed: (id: string) => void }) {
  const total = view.totals.total || 1;
  const groups = CLASS_ORDER.filter((k) => k !== "renda_fixa")
    .map((k) => ({ key: k as AssetClass, items: view.positions.filter((p) => p.assetClass === k) }))
    .filter((g) => g.items.length);
  const fixed = view.fixed.filter((f) => f.active);

  return (
    <div className="flex flex-col gap-5">
      {view.missingQuotes.length > 0 && (
        <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">Sem cotação agora para {view.missingQuotes.join(", ")}: usando o preço médio.</p>
      )}
      {groups.map((g) => {
        const sum = g.items.reduce((s, p) => s + p.valueBrl, 0);
        return (
          <section key={g.key} className="card overflow-hidden" aria-label={CLASS_LABEL[g.key]}>
            <GroupHeader label={CLASS_LABEL[g.key]} color={classVar(g.key)} value={sum} pct={(sum / total) * 100} count={g.items.length} />
            <table className="hidden w-full text-sm md:table">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 text-left font-medium">Ativo</th>
                  <th className="px-3 py-2 text-right font-medium">Quantidade</th>
                  <th className="px-3 py-2 text-right font-medium">Preço médio</th>
                  <th className="px-3 py-2 text-right font-medium">Cotação</th>
                  <th className="px-3 py-2 text-right font-medium">Dia</th>
                  <th className="px-3 py-2 text-right font-medium">Saldo</th>
                  <th className="px-3 py-2 text-right font-medium">Lucro</th>
                  <th className="px-4 py-2 text-right font-medium">% carteira</th>
                </tr>
              </thead>
              <tbody>
                {g.items.map((p) => (
                  <tr key={p.symbol} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold">{p.ticker}</p>
                      <p className="max-w-56 truncate text-xs text-muted">{p.name}</p>
                    </td>
                    <td className="tnum px-3 text-right">{qty(p.quantity)}</td>
                    <td className="tnum px-3 text-right">{money(p.avgPrice, p.currency)}</td>
                    <td className="tnum px-3 text-right">{money(p.price, p.currency)}</td>
                    <td className={cn("tnum px-3 text-right", p.changePct >= 0 ? "text-up" : "text-down")}>{fmt.pct(p.changePct)}</td>
                    <td className="tnum px-3 text-right font-medium">{fmt.brl(p.valueBrl)}</td>
                    <td className="px-3 text-right"><Pnl brl={p.pnlBrl} pct={p.pnlPct} /></td>
                    <td className="tnum px-4 text-right">{decimal((p.valueBrl / total) * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-line md:hidden">
              {g.items.map((p) => (
                <PositionCard key={p.symbol} p={p} share={(p.valueBrl / total) * 100} />
              ))}
            </ul>
          </section>
        );
      })}

      {fixed.length > 0 && (
        <section className="card overflow-hidden" aria-label="Renda fixa">
          <GroupHeader label="Renda fixa" color={classVar("renda_fixa")} value={fixed.reduce((s, f) => s + f.valueBrl, 0)} pct={(fixed.reduce((s, f) => s + f.valueBrl, 0) / total) * 100} count={fixed.length} />
          <ul className="divide-y divide-line">
            {fixed.map((f) => (
              <FixedRow key={f.fi.id} f={f} share={(f.valueBrl / total) * 100} onEdit={() => onEditFixed(f.fi.id)} />
            ))}
          </ul>
        </section>
      )}
      <p className="text-xs text-subtle">
        Preço médio inclui taxas. Ativos em dólar: custo no câmbio de cada compra e saldo no dólar de hoje ({money(view.fx)}). Quantidades já ajustadas por desdobramentos e bonificações.
      </p>
    </div>
  );
}

function GroupHeader({ label, color, value, pct, count }: { label: string; color: string; value: number; pct: number; count: number }) {
  return (
    <div className="flex items-center gap-2 border-b border-line bg-surface-2/60 px-4 py-2.5">
      <span className="size-2.5 rounded-sm" style={{ background: color }} aria-hidden />
      <h3 className="flex-1 text-sm font-semibold">
        {label} <span className="font-normal text-muted">· {count}</span>
      </h3>
      <span className="tnum text-sm font-medium">{fmt.brl(value)}</span>
      <span className="tnum w-14 text-right text-xs text-muted">{fmt.rate(pct, 1)}</span>
    </div>
  );
}

function PositionCard({ p, share }: { p: Position; share: number }) {
  return (
    <li className="grid grid-cols-2 gap-x-3 gap-y-1 px-4 py-3 text-sm">
      <div className="min-w-0">
        <p className="font-semibold">{p.ticker}</p>
        <p className="tnum text-xs text-muted">{qty(p.quantity)} × {money(p.avgPrice, p.currency)}</p>
      </div>
      <div className="text-right">
        <p className="tnum font-medium">{fmt.brl(p.valueBrl)}</p>
        <p className="tnum text-xs text-muted">{money(p.price, p.currency)} <span className={p.changePct >= 0 ? "text-up" : "text-down"}>{fmt.pct(p.changePct)}</span></p>
      </div>
      <p className="text-xs"><Pnl brl={p.pnlBrl} pct={p.pnlPct} /></p>
      <p className="tnum text-right text-xs text-muted">{decimal(share)}% da carteira</p>
    </li>
  );
}

function FixedRow({ f, share, onEdit }: { f: FixedIncomePosition; share: number; onEdit: () => void }) {
  const rate = f.fi.indexer === "cdi" || f.fi.indexer === "selic" ? `${decimal(f.fi.rate)}% ${f.fi.indexer === "cdi" ? "do CDI" : "da Selic"}` : f.fi.indexer === "pre" ? `${decimal(f.fi.rate)}% a.a.` : `IPCA + ${decimal(f.fi.rate)}%`;
  return (
    <li>
      <button type="button" onClick={onEdit} className="grid w-full grid-cols-2 gap-x-3 gap-y-1 px-4 py-3 text-left text-sm hover:bg-surface-2 md:grid-cols-[1.6fr_1fr_1fr_1fr_1fr]" title={INDEXER_LABEL[f.fi.indexer]}>
        <div className="min-w-0">
          <p className="truncate font-semibold">{f.fi.name}</p>
          <p className="text-xs text-muted">{KIND_LABEL[f.fi.kind]} · {rate}</p>
        </div>
        <p className="tnum text-right font-medium md:order-last">{fmt.brl(f.valueBrl)}</p>
        <p className="tnum text-xs text-muted md:text-right md:text-sm">Aplicado {fmt.brl(f.fi.amount)}</p>
        <p className="text-right text-xs md:text-sm"><Pnl brl={f.pnlBrl} pct={f.pnlPct} /></p>
        <p className="tnum col-span-2 text-xs text-muted md:col-span-1 md:text-right md:text-sm">
          {date(f.fi.start_date)} → {date(f.fi.maturity_date)} · {decimal(share)}%
        </p>
      </button>
    </li>
  );
}
