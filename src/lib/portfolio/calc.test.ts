import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adjustForSplits,
  allocationByClass,
  fixedIncomeSeries,
  incomeEvents,
  performance,
  positionsFrom,
  rebalance,
} from "./calc";
import { weekdays } from "./dates";
import type { AssetHistory, Benchmarks, FixedIncome, Trade } from "./types";

const close = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

const trade = (p: Partial<Trade>): Trade => ({
  id: Math.random().toString(36),
  portfolio_id: "p",
  symbol: "PETR4.SA",
  ticker: "PETR4",
  name: "Petrobras",
  asset_class: "acao",
  side: "buy",
  trade_date: "2026-01-05",
  quantity: 100,
  price: 10,
  fees: 0,
  currency: "BRL",
  fx_rate: 1,
  ...p,
});

const emptyBench = (p: Partial<Benchmarks> = {}): Benchmarks => ({ cdi: [], selic: [], ipca: [], ibov: [], usdbrl: [], ...p });
const history = (symbol: string, points: [string, number][], extra: Partial<AssetHistory> = {}): AssetHistory => ({
  symbol,
  currency: "BRL",
  dates: points.map((p) => p[0]),
  closes: points.map((p) => p[1]),
  dividends: [],
  splits: [],
  ...extra,
});

test("preço médio, venda e lucro realizado", () => {
  const trades = [
    trade({ quantity: 100, price: 10 }),
    trade({ quantity: 100, price: 20, trade_date: "2026-01-06" }),
    trade({ side: "sell", quantity: 50, price: 30, trade_date: "2026-01-07" }),
  ];
  const [p] = positionsFrom(trades, { "PETR4.SA": { symbol: "PETR4.SA", price: 25, previousClose: 24, changePct: 4.17, currency: "BRL" } }, 5);
  close(p.quantity, 150);
  close(p.avgPrice, 15);
  close(p.realizedBrl, 750);
  close(p.valueBrl, 3750);
  close(p.pnlBrl, 1500);
  close(p.dayChangeBrl, 150);
});

test("desdobramento depois da compra ajusta quantidade e preço", () => {
  const h = history("PETR4.SA", [], { splits: [{ date: "2026-03-01", value: 2 }] });
  const adj = adjustForSplits([trade({ quantity: 100, price: 10 }), trade({ trade_date: "2026-04-01", quantity: 10, price: 6 })], { "PETR4.SA": h });
  close(adj[0].quantity, 200);
  close(adj[0].price, 5);
  close(adj[1].quantity, 10); // compra depois do evento não muda
});

test("ativo em dólar: custo no câmbio da compra, valor no câmbio de hoje", () => {
  const t = trade({ symbol: "AAPL", ticker: "AAPL", asset_class: "us_stock", currency: "USD", quantity: 10, price: 100, fx_rate: 5 });
  const [p] = positionsFrom([t], { AAPL: { symbol: "AAPL", price: 110, previousClose: 110, changePct: 0, currency: "USD" } }, 6);
  close(p.costBrl, 5000);
  close(p.valueBrl, 6600);
  close(p.pnlBrl, 1600);
});

test("CDB 100% do CDI rende o CDI de cada dia útil", () => {
  const dates = weekdays("2026-01-05", "2026-01-16");
  const bench = emptyBench({ cdi: dates.map((date) => ({ date, value: 0.05 })) });
  const fi: FixedIncome = { id: "f", portfolio_id: "p", name: "CDB", kind: "cdb", indexer: "cdi", rate: 100, start_date: "2026-01-05", amount: 1000 };
  const s = fixedIncomeSeries(fi, dates, bench);
  close(s[0], 1000);
  close(s.at(-1)!, 1000 * Math.pow(1.0005, dates.length - 1));
  const s110 = fixedIncomeSeries({ ...fi, rate: 110 }, dates, bench);
  close(s110.at(-1)!, 1000 * Math.pow(1 + 0.0005 * 1.1, dates.length - 1));
});

test("rentabilidade por cotas ignora o efeito dos aportes", () => {
  const h = history("PETR4.SA", [
    ["2026-01-05", 10],
    ["2026-01-06", 11],
    ["2026-01-07", 11],
    ["2026-01-08", 12.1],
  ]);
  const trades = [trade({ quantity: 100, price: 10 }), trade({ trade_date: "2026-01-07", quantity: 1000, price: 11 })];
  const perf = performance(trades, [], { "PETR4.SA": h }, emptyBench(), [], {}, 5, "2026-01-08")!;
  close(perf.points[1].portfolio, 10);
  close(perf.points[2].portfolio, 10);
  close(perf.total, 21);
  close(perf.points.at(-1)!.value, 1100 * 12.1);
  close(perf.points.at(-1)!.invested, 1000 + 11000);
});

test("proventos usam a quantidade do dia anterior à data-ex", () => {
  const h = history("ITSA4.SA", [], { dividends: [{ date: "2026-02-10", value: 0.5 }, { date: "2026-01-02", value: 9 }] });
  const t = [
    trade({ symbol: "ITSA4.SA", ticker: "ITSA4", quantity: 100, trade_date: "2026-01-05" }),
    trade({ symbol: "ITSA4.SA", ticker: "ITSA4", quantity: 50, trade_date: "2026-02-10" }),
  ];
  const ev = incomeEvents(t, { "ITSA4.SA": h }, [], [], "2026-03-01");
  assert.equal(ev.length, 1);
  close(ev[0].amountBrl, 50);
});

test("rebalanceamento leva o aporte para a classe abaixo da meta", () => {
  const slices = allocationByClass(
    [{ assetClass: "acao", valueBrl: 100 } as never],
    [{ valueBrl: 0 } as never],
    [
      { portfolio_id: "p", key: "acao", target_pct: 50 },
      { portfolio_id: "p", key: "renda_fixa", target_pct: 50 },
    ],
  );
  const s = rebalance(slices, 100);
  assert.deepEqual(s.map((x) => x.key), ["renda_fixa"]);
  close(s[0].amountBrl, 100);
});
