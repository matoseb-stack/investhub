"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { withBase } from "@/lib/base-path";
import { money } from "@/lib/format";
import { todayBrt } from "@/lib/portfolio/dates";
import { portfolioActions } from "@/lib/portfolio/store";
import {
  CLASS_LABEL,
  INCOME_LABEL,
  INDEXER_LABEL,
  KIND_LABEL,
  type AssetClass,
  type AssetHistory,
  type FixedIncome,
  type FixedIncomeKind,
  type IncomeKind,
  type Indexer,
  type ManualIncome,
  type SearchResult,
  type Trade,
} from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/Icon";
import { ErrorText, Field, GhostButton, inputClass, PrimaryButton, Segmented } from "./ui";

/** Número digitado no padrão brasileiro ("1.234,56") ou com ponto decimal. */
export function parseNumber(v: string): number {
  const s = v.trim().replace(/\s|R\$|US\$/g, "");
  if (!s) return NaN;
  const normalized = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  return Number(normalized);
}

const show = (n: number | null | undefined, max = 8) =>
  n === null || n === undefined || !Number.isFinite(n) ? "" : n.toLocaleString("pt-BR", { maximumFractionDigits: max, useGrouping: false });

/**
 * Fechamento do ativo na data (ou no último pregão antes dela), no preço que
 * foi negociado naquele dia: o Yahoo ajusta o histórico por desdobramentos e
 * bonificações posteriores, então desfazemos esse ajuste.
 */
async function closeOn(symbol: string, date: string): Promise<number | null> {
  try {
    const res = await fetch(withBase(`/api/portfolio/history?s=${encodeURIComponent(symbol)}&from=${date}`));
    if (!res.ok) return null;
    const h = (await res.json()) as AssetHistory;
    let value: number | null = null;
    h.dates.forEach((d, i) => {
      if (d <= date) value = h.closes[i];
    });
    if (value === null) return null;
    const factor = h.splits.filter((s) => s.date > date).reduce((f, s) => f * s.value, 1);
    return (value as number) * factor;
  } catch {
    return null;
  }
}

function Actions({ busy, onCancel, label, onDelete }: { busy: boolean; onCancel: () => void; label: string; onDelete?: () => void }) {
  return (
    <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:items-center">
      {onDelete && (
        <button type="button" onClick={onDelete} className="inline-flex items-center gap-1.5 text-sm font-medium text-down hover:underline sm:mr-auto">
          <Icon name="trash" className="size-4" /> Excluir
        </button>
      )}
      <GhostButton type="button" onClick={onCancel} className={cn(!onDelete && "sm:ml-auto")}>
        Cancelar
      </GhostButton>
      <PrimaryButton type="submit" busy={busy}>
        {label}
      </PrimaryButton>
    </div>
  );
}

// ---------- Busca de ativo ----------

function AssetSearch({ value, onSelect }: { value: SearchResult | null; onSelect: (r: SearchResult | null) => void }) {
  const [query, setQuery] = useState(value?.ticker ?? "");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (value || query.trim().length < 2) {
      setResults([]);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    const controller = new AbortController();
    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(withBase(`/api/portfolio/search?q=${encodeURIComponent(query.trim())}`), { signal: controller.signal });
        const json = (await res.json()) as { results: SearchResult[] };
        setResults(json.results ?? []);
        setActive(0);
        setOpen(true);
      } catch {
        // digitação seguinte refaz a busca
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => controller.abort();
  }, [query, value]);

  const pick = (r: SearchResult) => {
    onSelect(r);
    setQuery(r.ticker);
    setOpen(false);
  };

  return (
    <div className="relative">
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
        <input
          className={cn(inputClass, "pl-9 uppercase placeholder:normal-case")}
          value={query}
          placeholder="Ex.: PETR4, HGLG11, IVVB11, AAPL, BTC"
          role="combobox"
          aria-expanded={open}
          aria-controls="asset-results"
          aria-autocomplete="list"
          autoComplete="off"
          onChange={(e) => {
            setQuery(e.target.value);
            if (value) onSelect(null);
          }}
          onFocus={() => results.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!open || !results.length) return;
            if (e.key === "ArrowDown") (e.preventDefault(), setActive((i) => Math.min(i + 1, results.length - 1)));
            if (e.key === "ArrowUp") (e.preventDefault(), setActive((i) => Math.max(i - 1, 0)));
            if (e.key === "Enter") (e.preventDefault(), pick(results[active]));
          }}
          required
        />
        {loading && <span className="absolute top-1/2 right-3 size-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-subtle border-t-transparent" aria-hidden />}
      </div>
      {open && !value && query.trim().length >= 2 && (
        <ul id="asset-results" role="listbox" className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-lg border border-line bg-surface py-1 shadow-pop">
          {results.length === 0 && !loading && <li className="px-3 py-2 text-sm text-muted">Nenhum ativo encontrado.</li>}
          {results.map((r, i) => (
            <li key={r.symbol} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(r)}
                className={cn("flex w-full items-center gap-3 px-3 py-2 text-left text-sm", i === active ? "bg-surface-2" : "hover:bg-surface-2")}
              >
                <span className="w-16 shrink-0 font-semibold">{r.ticker}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{r.name}</span>
                <span className="shrink-0 text-xs text-subtle">{CLASS_LABEL[r.asset_class]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- Compra e venda ----------

export function TradeForm({ initial, onDone }: { initial?: Trade; onDone: () => void }) {
  const [asset, setAsset] = useState<SearchResult | null>(
    initial ? { symbol: initial.symbol, ticker: initial.ticker, name: initial.name, asset_class: initial.asset_class, currency: initial.currency, exchange: "" } : null,
  );
  const [assetClass, setAssetClass] = useState<AssetClass>(initial?.asset_class ?? "acao");
  const [side, setSide] = useState<Trade["side"]>(initial?.side ?? "buy");
  const [date, setDate] = useState(initial?.trade_date ?? todayBrt());
  const [quantity, setQuantity] = useState(show(initial?.quantity));
  const [price, setPrice] = useState(show(initial?.price));
  const [fees, setFees] = useState(show(initial?.fees) || "0");
  const [fx, setFx] = useState(show(initial?.fx_rate, 4));
  const [priceHint, setPriceHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const priceTouched = useRef(Boolean(initial));
  const fxTouched = useRef(Boolean(initial));
  const currency = asset?.currency ?? "BRL";

  // Sugere o fechamento do dia e o dólar da data (a pessoa pode alterar).
  useEffect(() => {
    if (!asset || !date) return;
    let cancelled = false;
    setPriceHint("Buscando o preço do dia…");
    void closeOn(asset.symbol, date).then((close) => {
      if (cancelled) return;
      if (close === null) return setPriceHint(null);
      setPriceHint(`Fechamento em ${date.split("-").reverse().join("/")}: ${money(close, currency)}`);
      if (!priceTouched.current) setPrice(show(Number(close.toFixed(currency === "USD" && close < 10 ? 4 : 2))));
    });
    if (currency === "USD" && !fxTouched.current) void closeOn("BRL=X", date).then((v) => !cancelled && v && setFx(show(Number(v.toFixed(4)), 4)));
    return () => {
      cancelled = true;
    };
  }, [asset, date, currency]);

  useEffect(() => {
    if (asset && !initial) setAssetClass(asset.asset_class);
  }, [asset, initial]);

  const q = parseNumber(quantity);
  const p = parseNumber(price);
  const f = parseNumber(fees) || 0;
  const total = Number.isFinite(q) && Number.isFinite(p) ? q * p + (side === "buy" ? f : -f) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!asset) return setError("Escolha o ativo na lista.");
    if (!(q > 0)) return setError("Informe a quantidade.");
    if (!(p >= 0) || !Number.isFinite(p)) return setError("Informe o preço.");
    if (date > todayBrt()) return setError("A data não pode ser no futuro.");
    const fxRate = currency === "USD" ? parseNumber(fx) : 1;
    if (!(fxRate > 0)) return setError("Informe o dólar da data.");
    const row = {
      symbol: asset.symbol,
      ticker: asset.ticker,
      name: asset.name.slice(0, 200),
      asset_class: assetClass,
      side,
      trade_date: date,
      quantity: q,
      price: p,
      fees: f,
      currency,
      fx_rate: fxRate,
      notes: null,
    };
    setBusy(true);
    try {
      if (initial) await portfolioActions.update("trades", initial.id, row);
      else await portfolioActions.add("trades", row);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 p-5">
      <Segmented
        label="Tipo de operação"
        value={side}
        onChange={setSide}
        options={[
          { id: "buy", label: "Compra" },
          { id: "sell", label: "Venda" },
        ]}
      />
      <Field label="Ativo">
        <AssetSearch value={asset} onSelect={setAsset} />
      </Field>
      {asset && (
        <div className="grid gap-4 sm:grid-cols-2">
          <p className="truncate rounded-lg bg-surface-2 px-3 py-2 text-sm text-muted sm:col-span-1" title={asset.name}>
            {asset.name}
          </p>
          <Field label="Classe">
            <select className={inputClass} value={assetClass} onChange={(e) => setAssetClass(e.target.value as AssetClass)}>
              {(Object.keys(CLASS_LABEL) as (keyof typeof CLASS_LABEL)[])
                .filter((k) => k !== "renda_fixa")
                .map((k) => (
                  <option key={k} value={k}>
                    {CLASS_LABEL[k]}
                  </option>
                ))}
            </select>
          </Field>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Field label="Data">
          <input className={inputClass} type="date" value={date} max={todayBrt()} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="Quantidade">
          <input className={inputClass} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="100" required />
        </Field>
        <Field label={`Preço unitário (${currency === "USD" ? "US$" : "R$"})`} hint={priceHint} className="col-span-2 sm:col-span-1">
          <input
            className={inputClass}
            inputMode="decimal"
            value={price}
            onChange={(e) => {
              priceTouched.current = true;
              setPrice(e.target.value);
            }}
            placeholder="0,00"
            required
          />
        </Field>
        <Field label={`Taxas (${currency === "USD" ? "US$" : "R$"})`} className="col-span-2 sm:col-span-1">
          <input className={inputClass} inputMode="decimal" value={fees} onChange={(e) => setFees(e.target.value)} />
        </Field>
        {currency === "USD" && (
          <Field label="Dólar na data (R$)" hint="Usado no custo em reais. Preenchido com o câmbio do dia." className="col-span-2">
            <input
              className={inputClass}
              inputMode="decimal"
              value={fx}
              onChange={(e) => {
                fxTouched.current = true;
                setFx(e.target.value);
              }}
              required
            />
          </Field>
        )}
      </div>
      {total !== null && (
        <p className="text-sm text-muted">
          Total da operação: <strong className="tnum text-fg">{money(total, currency)}</strong>
          {currency === "USD" && parseNumber(fx) > 0 && <span className="tnum"> ≈ {money(total * parseNumber(fx))}</span>}
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      <Actions busy={busy} onCancel={onDone} label={initial ? "Salvar alterações" : side === "buy" ? "Adicionar compra" : "Adicionar venda"} onDelete={initial ? () => remove("trades", initial.id, onDone, setError) : undefined} />
    </form>
  );
}

async function remove(table: "trades" | "fixed_income" | "incomes", id: string, onDone: () => void, setError: (e: string) => void) {
  if (!window.confirm("Excluir este lançamento?")) return;
  try {
    await portfolioActions.remove(table, id);
    onDone();
  } catch (err) {
    setError(err instanceof Error ? err.message : "Não foi possível excluir.");
  }
}

// ---------- Renda fixa ----------

const INDEXER_HINT: Record<Indexer, string> = {
  cdi: "Ex.: 110 para um CDB que paga 110% do CDI.",
  selic: "Tesouro Selic: 100. A taxa extra do título é pequena e fica de fora.",
  pre: "Taxa ao ano, ex.: 12,5.",
  ipca: "Taxa real ao ano somada ao IPCA, ex.: 6,2.",
};

export function FixedIncomeForm({ initial, onDone }: { initial?: FixedIncome; onDone: () => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState<FixedIncomeKind>(initial?.kind ?? "cdb");
  const [indexer, setIndexer] = useState<Indexer>(initial?.indexer ?? "cdi");
  const [rate, setRate] = useState(show(initial?.rate) || "100");
  const [start, setStart] = useState(initial?.start_date ?? todayBrt());
  const [maturity, setMaturity] = useState(initial?.maturity_date ?? "");
  const [amount, setAmount] = useState(show(initial?.amount));
  const [redeemed, setRedeemed] = useState(Boolean(initial?.redeemed_at));
  const [redeemedAt, setRedeemedAt] = useState(initial?.redeemed_at ?? todayBrt());
  const [redeemedAmount, setRedeemedAmount] = useState(show(initial?.redeemed_amount));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const r = parseNumber(rate);
    const a = parseNumber(amount);
    if (!name.trim()) return setError("Dê um nome ao título (ex.: CDB Banco X 2028).");
    if (!(r >= 0)) return setError("Informe a taxa.");
    if (!(a > 0)) return setError("Informe o valor aplicado.");
    if (maturity && maturity < start) return setError("O vencimento precisa ser depois da aplicação.");
    const ra = parseNumber(redeemedAmount);
    if (redeemed && !(ra >= 0)) return setError("Informe o valor resgatado.");
    const row = {
      name: name.trim(),
      kind,
      indexer,
      rate: r,
      start_date: start,
      maturity_date: maturity || null,
      amount: a,
      redeemed_at: redeemed ? redeemedAt : null,
      redeemed_amount: redeemed ? ra : null,
      notes: null,
    };
    setBusy(true);
    try {
      if (initial) await portfolioActions.update("fixed_income", initial.id, row);
      else await portfolioActions.add("fixed_income", row);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 p-5">
      <Field label="Nome do título">
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: CDB Banco Inter 2028" maxLength={120} required />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Tipo">
          <select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as FixedIncomeKind)}>
            {(Object.keys(KIND_LABEL) as FixedIncomeKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Rentabilidade">
          <select
            className={inputClass}
            value={indexer}
            onChange={(e) => {
              const v = e.target.value as Indexer;
              setIndexer(v);
              if (v === "cdi" || v === "selic") setRate("100");
            }}
          >
            {(Object.keys(INDEXER_LABEL) as Indexer[]).map((k) => (
              <option key={k} value={k}>
                {INDEXER_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Taxa" hint={INDEXER_HINT[indexer]} className="col-span-2 sm:col-span-1">
          <input className={inputClass} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} required />
        </Field>
        <Field label="Valor aplicado (R$)" className="col-span-2 sm:col-span-1">
          <input className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1.000,00" required />
        </Field>
        <Field label="Data da aplicação">
          <input className={inputClass} type="date" value={start} max={todayBrt()} onChange={(e) => setStart(e.target.value)} required />
        </Field>
        <Field label="Vencimento (opcional)">
          <input className={inputClass} type="date" value={maturity} min={start} onChange={(e) => setMaturity(e.target.value)} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={redeemed} onChange={(e) => setRedeemed(e.target.checked)} className="size-4 accent-[var(--accent)]" />
        Já resgatei este título
      </label>
      {redeemed && (
        <div className="grid grid-cols-2 gap-4">
          <Field label="Data do resgate">
            <input className={inputClass} type="date" value={redeemedAt} min={start} max={todayBrt()} onChange={(e) => setRedeemedAt(e.target.value)} required />
          </Field>
          <Field label="Valor recebido (R$)">
            <input className={inputClass} inputMode="decimal" value={redeemedAmount} onChange={(e) => setRedeemedAmount(e.target.value)} required />
          </Field>
        </div>
      )}
      <p className="text-xs text-subtle">O valor atual é bruto (antes do IR), calculado com o CDI, a Selic e o IPCA do Banco Central.</p>
      <ErrorText>{error}</ErrorText>
      <Actions busy={busy} onCancel={onDone} label={initial ? "Salvar alterações" : "Adicionar título"} onDelete={initial ? () => remove("fixed_income", initial.id, onDone, setError) : undefined} />
    </form>
  );
}

// ---------- Provento manual ----------

export function IncomeForm({ initial, onDone }: { initial?: ManualIncome; onDone: () => void }) {
  const [ticker, setTicker] = useState(initial?.ticker ?? "");
  const [kind, setKind] = useState<IncomeKind>(initial?.kind ?? "dividendo");
  const [date, setDate] = useState(initial?.pay_date ?? todayBrt());
  const [amount, setAmount] = useState(show(initial?.amount));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const a = parseNumber(amount);
    if (!ticker.trim()) return setError("Informe o ativo.");
    if (!(a > 0)) return setError("Informe o valor recebido.");
    const row = { ticker: ticker.trim().toUpperCase(), kind, pay_date: date, amount: a, notes: null };
    setBusy(true);
    try {
      if (initial) await portfolioActions.update("incomes", initial.id, row);
      else await portfolioActions.add("incomes", row);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 p-5">
      <p className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent">
        Dividendos, JCP e rendimentos das ações, FIIs e ETFs da bolsa entram sozinhos. Use este formulário só para o que faltar (ex.: juros de um título).
      </p>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Ativo">
          <input className={cn(inputClass, "uppercase")} value={ticker} onChange={(e) => setTicker(e.target.value)} placeholder="Ex.: CDB X" maxLength={40} required />
        </Field>
        <Field label="Tipo">
          <select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as IncomeKind)}>
            {(Object.keys(INCOME_LABEL) as IncomeKind[]).map((k) => (
              <option key={k} value={k}>
                {INCOME_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Data do pagamento">
          <input className={inputClass} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="Valor recebido (R$)">
          <input className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </Field>
      </div>
      <ErrorText>{error}</ErrorText>
      <Actions busy={busy} onCancel={onDone} label={initial ? "Salvar alterações" : "Adicionar provento"} onDelete={initial ? () => remove("incomes", initial.id, onDone, setError) : undefined} />
    </form>
  );
}
