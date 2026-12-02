"use client";

import { useState } from "react";
import { usePortfolio } from "@/hooks/usePortfolio";
import { fmt, money } from "@/lib/format";
import { CLASS_LABEL, INCOME_LABEL, KIND_LABEL } from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/Icon";
import { EmptyState, Segmented } from "./ui";

export type EditTarget = { table: "trades" | "fixed_income" | "incomes"; id: string };
type Filter = "trades" | "fixed_income" | "incomes";

const date = (iso: string) => iso.split("-").reverse().join("/");
const qty = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 8 });

export function TransactionsView({ onEdit, onNew }: { onEdit: (t: EditTarget) => void; onNew: () => void }) {
  const data = usePortfolio((s) => s.data);
  const [filter, setFilter] = useState<Filter>("trades");
  const [query, setQuery] = useState("");
  const q = query.trim().toUpperCase();

  const trades = [...data.trades].filter((t) => !q || t.ticker.includes(q)).sort((a, b) => (a.trade_date < b.trade_date ? 1 : -1));
  const fixed = [...data.fixedIncome].filter((f) => !q || f.name.toUpperCase().includes(q)).sort((a, b) => (a.start_date < b.start_date ? 1 : -1));
  const incomes = [...data.incomes].filter((i) => !q || i.ticker.includes(q)).sort((a, b) => (a.pay_date < b.pay_date ? 1 : -1));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Segmented
          label="Tipo de lançamento"
          value={filter}
          onChange={setFilter}
          options={[
            { id: "trades", label: `Compras e vendas (${data.trades.length})` },
            { id: "fixed_income", label: `Renda fixa (${data.fixedIncome.length})` },
            { id: "incomes", label: `Proventos manuais (${data.incomes.length})` },
          ]}
        />
        <label className="relative sm:ml-auto sm:w-56">
          <span className="sr-only">Filtrar lançamentos</span>
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filtrar por ativo" className="w-full rounded-lg border border-line bg-surface py-2 pr-3 pl-9 text-[16px] outline-none focus:border-accent sm:text-sm" />
        </label>
      </div>

      {filter === "trades" &&
        (trades.length ? (
          <ul className="card divide-y divide-line overflow-hidden">
            {trades.map((t) => (
              <Row key={t.id} onClick={() => onEdit({ table: "trades", id: t.id })}>
                <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", t.side === "buy" ? "bg-up-soft text-up" : "bg-down-soft text-down")}>
                  {t.side === "buy" ? "Compra" : "Venda"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{t.ticker}</span>
                  <span className="ml-2 text-xs text-muted">{CLASS_LABEL[t.asset_class]}</span>
                  <span className="tnum block text-xs text-muted">
                    {qty(t.quantity)} × {money(t.price, t.currency)}
                    {t.fees > 0 && ` + ${money(t.fees, t.currency)} de taxas`}
                  </span>
                </span>
                <span className="text-right">
                  <span className="tnum block font-medium">{money(t.quantity * t.price + (t.side === "buy" ? t.fees : -t.fees), t.currency)}</span>
                  <span className="tnum block text-xs text-muted">{date(t.trade_date)}</span>
                </span>
              </Row>
            ))}
          </ul>
        ) : (
          <Empty q={q} onNew={onNew} />
        ))}

      {filter === "fixed_income" &&
        (fixed.length ? (
          <ul className="card divide-y divide-line overflow-hidden">
            {fixed.map((f) => (
              <Row key={f.id} onClick={() => onEdit({ table: "fixed_income", id: f.id })}>
                <span className="rounded-md bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">{KIND_LABEL[f.kind]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{f.name}</span>
                  <span className="block text-xs text-muted">{f.redeemed_at ? `Resgatado em ${date(f.redeemed_at)}` : f.maturity_date ? `Vence em ${date(f.maturity_date)}` : "Sem vencimento"}</span>
                </span>
                <span className="text-right">
                  <span className="tnum block font-medium">{fmt.brl(f.amount)}</span>
                  <span className="tnum block text-xs text-muted">{date(f.start_date)}</span>
                </span>
              </Row>
            ))}
          </ul>
        ) : (
          <Empty q={q} onNew={onNew} />
        ))}

      {filter === "incomes" &&
        (incomes.length ? (
          <ul className="card divide-y divide-line overflow-hidden">
            {incomes.map((i) => (
              <Row key={i.id} onClick={() => onEdit({ table: "incomes", id: i.id })}>
                <span className="rounded-md bg-up-soft px-2 py-0.5 text-xs font-semibold text-up">{INCOME_LABEL[i.kind]}</span>
                <span className="min-w-0 flex-1 font-semibold">{i.ticker}</span>
                <span className="text-right">
                  <span className="tnum block font-medium">{fmt.brl(i.amount)}</span>
                  <span className="tnum block text-xs text-muted">{date(i.pay_date)}</span>
                </span>
              </Row>
            ))}
          </ul>
        ) : (
          <EmptyState title={q ? "Nada encontrado" : "Nenhum provento manual"}>
            Os proventos das ações, FIIs e ETFs são calculados sozinhos na aba Proventos. Lance aqui só o que faltar.
          </EmptyState>
        ))}
    </div>
  );
}

function Row({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-surface-2">
        {children}
        <Icon name="pencil" className="size-4 shrink-0 text-subtle" />
      </button>
    </li>
  );
}

function Empty({ q, onNew }: { q: string; onNew: () => void }) {
  return (
    <EmptyState
      title={q ? "Nada encontrado" : "Nenhum lançamento ainda"}
      action={
        !q && (
          <button type="button" onClick={onNew} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white dark:text-slate-900">
            Novo lançamento
          </button>
        )
      }
    >
      {q ? "Tente outro termo." : "Cadastre suas compras para acompanhar preço médio, lucro e rentabilidade."}
    </EmptyState>
  );
}
