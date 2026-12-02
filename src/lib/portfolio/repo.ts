import type { SupabaseClient } from "@supabase/supabase-js";
import type { FixedIncome, ManualIncome, Portfolio, PortfolioData, Target, Trade } from "./types";

/**
 * Onde a carteira é guardada: no Supabase (conta do usuário, sincroniza entre
 * aparelhos) ou no navegador (sem login). A interface é a mesma.
 */
export type RecordTable = "trades" | "fixed_income" | "incomes";
type RowOf<T extends RecordTable> = T extends "trades" ? Trade : T extends "fixed_income" ? FixedIncome : ManualIncome;
export type NewRow<T extends RecordTable> = Omit<RowOf<T>, "id">;

export interface PortfolioRepo {
  readonly kind: "cloud" | "local";
  listPortfolios(): Promise<Portfolio[]>;
  createPortfolio(name: string): Promise<Portfolio>;
  renamePortfolio(id: string, name: string): Promise<void>;
  deletePortfolio(id: string): Promise<void>;
  load(portfolioId: string): Promise<PortfolioData>;
  insert<T extends RecordTable>(table: T, row: NewRow<T>): Promise<RowOf<T>>;
  update<T extends RecordTable>(table: T, id: string, patch: Partial<NewRow<T>>): Promise<RowOf<T>>;
  remove(table: RecordTable, id: string): Promise<void>;
  setTargets(portfolioId: string, targets: { key: string; target_pct: number }[]): Promise<Target[]>;
}

// ---------- Supabase ----------

/** numeric do Postgres pode chegar como texto: normaliza para número. */
const NUMERIC = ["quantity", "price", "fees", "fx_rate", "rate", "amount", "redeemed_amount", "target_pct"] as const;
function normalize<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = { ...row };
  for (const k of NUMERIC) if (out[k] !== null && out[k] !== undefined) out[k] = Number(out[k]);
  delete out.user_id;
  delete out.created_at;
  return out as T;
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export class SupabaseRepo implements PortfolioRepo {
  readonly kind = "cloud" as const;
  constructor(private db: SupabaseClient) {}

  async listPortfolios() {
    const rows = check(await this.db.from("portfolios").select("id, name, created_at").order("created_at"));
    return rows as Portfolio[];
  }
  async createPortfolio(name: string) {
    return check(await this.db.from("portfolios").insert({ name }).select("id, name, created_at").single()) as Portfolio;
  }
  async renamePortfolio(id: string, name: string) {
    check(await this.db.from("portfolios").update({ name }).eq("id", id));
  }
  async deletePortfolio(id: string) {
    check(await this.db.from("portfolios").delete().eq("id", id));
  }
  async load(portfolioId: string): Promise<PortfolioData> {
    const [trades, fixedIncome, incomes, targets] = await Promise.all([
      this.db.from("trades").select("*").eq("portfolio_id", portfolioId).order("trade_date"),
      this.db.from("fixed_income").select("*").eq("portfolio_id", portfolioId).order("start_date"),
      this.db.from("incomes").select("*").eq("portfolio_id", portfolioId).order("pay_date"),
      this.db.from("targets").select("*").eq("portfolio_id", portfolioId),
    ]);
    return {
      trades: check(trades).map((r) => normalize<Trade>(r)),
      fixedIncome: check(fixedIncome).map((r) => normalize<FixedIncome>(r)),
      incomes: check(incomes).map((r) => normalize<ManualIncome>(r)),
      targets: check(targets).map((r) => normalize<Target>(r)),
    };
  }
  async insert<T extends RecordTable>(table: T, row: NewRow<T>) {
    return normalize<RowOf<T>>(check(await this.db.from(table).insert(row as Record<string, unknown>).select("*").single()));
  }
  async update<T extends RecordTable>(table: T, id: string, patch: Partial<NewRow<T>>) {
    return normalize<RowOf<T>>(check(await this.db.from(table).update(patch as Record<string, unknown>).eq("id", id).select("*").single()));
  }
  async remove(table: RecordTable, id: string) {
    check(await this.db.from(table).delete().eq("id", id));
  }
  async setTargets(portfolioId: string, targets: { key: string; target_pct: number }[]) {
    check(await this.db.from("targets").delete().eq("portfolio_id", portfolioId));
    if (!targets.length) return [];
    const rows = check(await this.db.from("targets").insert(targets.map((t) => ({ ...t, portfolio_id: portfolioId }))).select("*"));
    return rows.map((r) => normalize<Target>(r));
  }
}

// ---------- Navegador (sem login) ----------

const LOCAL_KEY = "investhub:carteira:v1";

interface LocalState {
  portfolios: Portfolio[];
  trades: Trade[];
  fixed_income: FixedIncome[];
  incomes: ManualIncome[];
  targets: Target[];
}

const emptyLocal = (): LocalState => ({ portfolios: [], trades: [], fixed_income: [], incomes: [], targets: [] });
const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

export function readLocal(): LocalState {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? { ...emptyLocal(), ...(JSON.parse(raw) as LocalState) } : emptyLocal();
  } catch {
    return emptyLocal();
  }
}

export function localHasData(): boolean {
  const s = readLocal();
  return s.trades.length + s.fixed_income.length + s.incomes.length > 0;
}

export function clearLocal() {
  try {
    localStorage.removeItem(LOCAL_KEY);
  } catch {}
}

export class LocalRepo implements PortfolioRepo {
  readonly kind = "local" as const;
  private state = readLocal();

  private save() {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(this.state));
    } catch {
      throw new Error("Não foi possível salvar neste navegador (armazenamento cheio ou bloqueado).");
    }
  }
  async listPortfolios() {
    return [...this.state.portfolios];
  }
  async createPortfolio(name: string) {
    const p = { id: uid(), name, created_at: new Date().toISOString() };
    this.state.portfolios.push(p);
    this.save();
    return p;
  }
  async renamePortfolio(id: string, name: string) {
    this.state.portfolios = this.state.portfolios.map((p) => (p.id === id ? { ...p, name } : p));
    this.save();
  }
  async deletePortfolio(id: string) {
    const s = this.state;
    s.portfolios = s.portfolios.filter((p) => p.id !== id);
    s.trades = s.trades.filter((r) => r.portfolio_id !== id);
    s.fixed_income = s.fixed_income.filter((r) => r.portfolio_id !== id);
    s.incomes = s.incomes.filter((r) => r.portfolio_id !== id);
    s.targets = s.targets.filter((r) => r.portfolio_id !== id);
    this.save();
  }
  async load(portfolioId: string): Promise<PortfolioData> {
    const s = this.state;
    return {
      trades: s.trades.filter((r) => r.portfolio_id === portfolioId),
      fixedIncome: s.fixed_income.filter((r) => r.portfolio_id === portfolioId),
      incomes: s.incomes.filter((r) => r.portfolio_id === portfolioId),
      targets: s.targets.filter((r) => r.portfolio_id === portfolioId),
    };
  }
  async insert<T extends RecordTable>(table: T, row: NewRow<T>) {
    const full = { ...row, id: uid() } as RowOf<T>;
    (this.state[table] as RowOf<T>[]).push(full);
    this.save();
    return full;
  }
  async update<T extends RecordTable>(table: T, id: string, patch: Partial<NewRow<T>>) {
    const list = this.state[table] as RowOf<T>[];
    const i = list.findIndex((r) => r.id === id);
    if (i < 0) throw new Error("Registro não encontrado.");
    list[i] = { ...list[i], ...patch };
    this.save();
    return list[i];
  }
  async remove(table: RecordTable, id: string) {
    (this.state[table] as { id: string }[]) = (this.state[table] as { id: string }[]).filter((r) => r.id !== id);
    this.save();
  }
  async setTargets(portfolioId: string, targets: { key: string; target_pct: number }[]) {
    const rows = targets.map((t) => ({ ...t, portfolio_id: portfolioId }));
    this.state.targets = [...this.state.targets.filter((t) => t.portfolio_id !== portfolioId), ...rows];
    this.save();
    return rows;
  }
}
