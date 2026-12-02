import type { SupabaseClient } from "@supabase/supabase-js";
import { withBase } from "../base-path";
import { createExternalStore } from "../external-store";
import { getSupabase, supabaseConfigured } from "../supabase/client";
import { clearLocal, localHasData, LocalRepo, readLocal, SupabaseRepo, type NewRow, type PortfolioRepo, type RecordTable } from "./repo";
import type { AssetHistory, Benchmarks, LiveQuote, Portfolio, PortfolioData } from "./types";

export type AuthStatus = "loading" | "signed_out" | "signed_in" | "local";

export interface PortfolioState {
  auth: { status: AuthStatus; email?: string; name?: string; recovery: boolean };
  portfolios: Portfolio[];
  currentId: string | null;
  data: PortfolioData;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  /** Há carteira salva neste navegador que pode ir para a conta. */
  canImportLocal: boolean;
  market: {
    quotes: Record<string, LiveQuote>;
    fx: number | null;
    quotesAt: number;
    histories: Record<string, AssetHistory>;
    bench: Benchmarks | null;
    loading: boolean;
    failed: string[];
  };
}

const EMPTY_DATA: PortfolioData = { trades: [], fixedIncome: [], incomes: [], targets: [] };
const CURRENT_KEY = "investhub:carteira:atual";
const QUOTES_MS = 60_000;

const initial: PortfolioState = {
  auth: { status: "loading", recovery: false },
  portfolios: [],
  currentId: null,
  data: EMPTY_DATA,
  status: "idle",
  error: null,
  canImportLocal: false,
  market: { quotes: {}, fx: null, quotesAt: 0, histories: {}, bench: null, loading: false, failed: [] },
};

const message = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado. Tente de novo.");

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(withBase(path), { cache: "no-store" });
  if (!res.ok) throw new Error(`Falha ao carregar ${path.split("?")[0]} (${res.status})`);
  return (await res.json()) as T;
}

function createPortfolioStore() {
  let repo: PortfolioRepo | null = null;
  let started = false;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  /** Data inicial já carregada para cada histórico e para os índices. */
  const historyFrom = new Map<string, string>();
  let benchFrom: string | null = null;
  let loadToken = 0;

  const store = createExternalStore<PortfolioState>(initial, start, stopPolling);
  const get = store.get;
  const set = (patch: Partial<PortfolioState>) => store.set({ ...get(), ...patch });
  const setMarket = (patch: Partial<PortfolioState["market"]>) => set({ market: { ...get().market, ...patch } });

  // ---------- Sessão ----------

  function start() {
    startPolling();
    if (started) return;
    started = true;
    const db = getSupabase();
    if (!db) {
      repo = new LocalRepo();
      set({ auth: { status: "local", recovery: false } });
      void loadPortfolios();
      return;
    }
    db.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") set({ auth: { ...get().auth, recovery: true } });
      if (session?.user) {
        const signedBefore = get().auth.status === "signed_in";
        const meta = session.user.user_metadata as { full_name?: string; name?: string } | undefined;
        set({ auth: { status: "signed_in", email: session.user.email, name: meta?.full_name ?? meta?.name, recovery: get().auth.recovery } });
        if (!signedBefore) {
          repo = new SupabaseRepo(db);
          // Fora do callback: o Supabase não deve ser chamado de dentro dele.
          setTimeout(() => void loadPortfolios(), 0);
        }
      } else if (event === "SIGNED_OUT" || event === "INITIAL_SESSION") {
        repo = null;
        set({ ...initial, auth: { status: "signed_out", recovery: false }, market: get().market });
      }
    });
  }

  /** Cotações a cada minuto só com a aba Carteira aberta e visível. */
  let panelOpen = false;
  function startPolling() {
    if (pollTimer || typeof window === "undefined") return;
    pollTimer = setInterval(() => {
      if (panelOpen && document.visibilityState === "visible" && get().data.trades.length) void refreshQuotes();
    }, QUOTES_MS);
  }

  function stopPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
  }

  // ---------- Carteiras ----------

  async function loadPortfolios() {
    if (!repo) return;
    const token = ++loadToken;
    set({ status: "loading", error: null });
    try {
      let list = await repo.listPortfolios();
      if (!list.length) list = [await repo.createPortfolio("Minha carteira")];
      if (token !== loadToken) return;
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(CURRENT_KEY);
      } catch {}
      const currentId = list.some((p) => p.id === saved) ? saved! : list[0].id;
      set({ portfolios: list, currentId, canImportLocal: repo.kind === "cloud" && localHasData() });
      await loadData(currentId);
    } catch (e) {
      if (token === loadToken) set({ status: "error", error: message(e) });
    }
  }

  async function loadData(id: string) {
    if (!repo) return;
    const token = ++loadToken;
    set({ status: "loading", error: null });
    try {
      const data = await repo.load(id);
      if (token !== loadToken) return;
      set({ data, status: "ready" });
      void refreshMarket();
    } catch (e) {
      if (token === loadToken) set({ status: "error", error: message(e) });
    }
  }

  function requireRepo(): PortfolioRepo {
    if (!repo) throw new Error("Entre na sua conta para salvar a carteira.");
    return repo;
  }

  // ---------- Dados de mercado ----------

  function symbolsAndStart() {
    const { trades, fixedIncome } = get().data;
    const symbols = [...new Set(trades.map((t) => t.symbol))];
    const dates = [...trades.map((t) => t.trade_date), ...fixedIncome.map((f) => f.start_date)].sort();
    return { symbols, start: dates[0] ?? null };
  }

  async function refreshQuotes() {
    const { symbols } = symbolsAndStart();
    try {
      const res = await getJson<{ quotes: Record<string, LiveQuote>; fx: number | null; failed: string[] }>(
        `/api/portfolio/quotes?s=${encodeURIComponent(symbols.join(","))}`,
      );
      setMarket({ quotes: { ...get().market.quotes, ...res.quotes }, fx: res.fx ?? get().market.fx, quotesAt: Date.now(), failed: res.failed });
    } catch {
      // Mantém as últimas cotações; a próxima rodada tenta de novo.
    }
  }

  async function refreshMarket() {
    const { symbols, start } = symbolsAndStart();
    setMarket({ loading: true });
    const tasks: Promise<unknown>[] = [refreshQuotes()];
    if (start) {
      for (const s of symbols) {
        const from = historyFrom.get(s);
        if (from && from <= start) continue;
        tasks.push(
          getJson<AssetHistory>(`/api/portfolio/history?s=${encodeURIComponent(s)}&from=${start}`)
            .then((h) => {
              historyFrom.set(s, start);
              setMarket({ histories: { ...get().market.histories, [s]: h } });
            })
            .catch(() => undefined),
        );
      }
      if (!benchFrom || benchFrom > start) {
        tasks.push(
          getJson<Benchmarks>(`/api/portfolio/benchmarks?from=${start}`)
            .then((bench) => {
              benchFrom = start;
              setMarket({ bench });
            })
            .catch(() => undefined),
        );
      }
    }
    await Promise.all(tasks);
    setMarket({ loading: false });
  }

  // ---------- Ações expostas ----------

  const actions = {
    async selectPortfolio(id: string) {
      set({ currentId: id });
      try {
        localStorage.setItem(CURRENT_KEY, id);
      } catch {}
      await loadData(id);
    },
    async createPortfolio(name: string) {
      const p = await requireRepo().createPortfolio(name.trim());
      set({ portfolios: [...get().portfolios, p] });
      await actions.selectPortfolio(p.id);
    },
    async renamePortfolio(id: string, name: string) {
      await requireRepo().renamePortfolio(id, name.trim());
      set({ portfolios: get().portfolios.map((p) => (p.id === id ? { ...p, name: name.trim() } : p)) });
    },
    async deletePortfolio(id: string) {
      await requireRepo().deletePortfolio(id);
      const rest = get().portfolios.filter((p) => p.id !== id);
      set({ portfolios: rest });
      if (rest.length) await actions.selectPortfolio(rest[0].id);
      else await loadPortfolios();
    },
    async add<T extends RecordTable>(table: T, row: Omit<NewRow<T>, "portfolio_id">) {
      const portfolio_id = get().currentId;
      if (!portfolio_id) throw new Error("Nenhuma carteira selecionada.");
      const saved = await requireRepo().insert(table, { ...row, portfolio_id } as NewRow<T>);
      patchList(table, (list) => [...list, saved]);
      if (table !== "incomes") void refreshMarket();
      return saved;
    },
    async update<T extends RecordTable>(table: T, id: string, patch: Partial<NewRow<T>>) {
      const saved = await requireRepo().update(table, id, patch);
      patchList(table, (list) => list.map((r) => (r.id === id ? saved : r)));
      if (table !== "incomes") void refreshMarket();
      return saved;
    },
    async remove(table: RecordTable, id: string) {
      await requireRepo().remove(table, id);
      patchList(table, (list) => list.filter((r) => r.id !== id));
    },
    async setTargets(targets: { key: string; target_pct: number }[]) {
      const id = get().currentId;
      if (!id) return;
      const saved = await requireRepo().setTargets(id, targets);
      set({ data: { ...get().data, targets: saved } });
    },
    refreshMarket: () => void refreshMarket(),
    /** A aba Carteira avisa quando abre/fecha (liga o polling das cotações). */
    setPanelOpen(open: boolean) {
      const wasClosed = !panelOpen;
      panelOpen = open;
      if (open && wasClosed && get().data.trades.length && Date.now() - get().market.quotesAt > QUOTES_MS) void refreshQuotes();
    },

    // ----- Conta -----
    async signIn(email: string, password: string) {
      const { error } = await auth().signInWithPassword({ email, password });
      if (error) throw new Error(authMessage(error.message));
    },
    async signUp(email: string, password: string, name: string) {
      const { data, error } = await auth().signUp({ email, password, options: { data: { full_name: name }, emailRedirectTo: redirectUrl() } });
      if (error) throw new Error(authMessage(error.message));
      return { needsConfirmation: !data.session };
    },
    async magicLink(email: string) {
      const { error } = await auth().signInWithOtp({ email, options: { emailRedirectTo: redirectUrl() } });
      if (error) throw new Error(authMessage(error.message));
    },
    async google() {
      const { error } = await auth().signInWithOAuth({ provider: "google", options: { redirectTo: redirectUrl() } });
      if (error) throw new Error(authMessage(error.message));
    },
    async resetPassword(email: string) {
      const { error } = await auth().resetPasswordForEmail(email, { redirectTo: redirectUrl() });
      if (error) throw new Error(authMessage(error.message));
    },
    async updatePassword(password: string) {
      const { error } = await auth().updateUser({ password });
      if (error) throw new Error(authMessage(error.message));
      set({ auth: { ...get().auth, recovery: false } });
    },
    async signOut() {
      await auth().signOut();
    },
    /** Leva a carteira salva neste navegador para a conta. */
    async importLocal() {
      const target = requireRepo();
      if (target.kind !== "cloud") return;
      const local = readLocal();
      const before = await target.listPortfolios();
      let firstImported: string | null = null;
      for (const p of local.portfolios) {
        const created = await target.createPortfolio(p.name);
        firstImported ??= created.id;
        const strip = <R extends { id: string; portfolio_id: string }>(r: R) => {
          const { id: _id, ...rest } = r;
          return { ...rest, portfolio_id: created.id };
        };
        for (const t of local.trades.filter((r) => r.portfolio_id === p.id)) await target.insert("trades", strip(t));
        for (const f of local.fixed_income.filter((r) => r.portfolio_id === p.id)) await target.insert("fixed_income", strip(f));
        for (const i of local.incomes.filter((r) => r.portfolio_id === p.id)) await target.insert("incomes", strip(i));
        const targets = local.targets.filter((r) => r.portfolio_id === p.id).map(({ key, target_pct }) => ({ key, target_pct }));
        if (targets.length) await target.setTargets(created.id, targets);
      }
      // A carteira vazia criada no primeiro login dá lugar às importadas.
      for (const p of before) {
        const d = await target.load(p.id);
        if (!d.trades.length && !d.fixedIncome.length && !d.incomes.length && !d.targets.length) await target.deletePortfolio(p.id);
      }
      clearLocal();
      try {
        if (firstImported) localStorage.setItem(CURRENT_KEY, firstImported);
      } catch {}
      set({ canImportLocal: false });
      await loadPortfolios();
    },
    dismissImport() {
      set({ canImportLocal: false });
    },
  };

  function patchList(table: RecordTable, fn: (list: { id: string }[]) => { id: string }[]) {
    const key = table === "trades" ? "trades" : table === "fixed_income" ? "fixedIncome" : "incomes";
    const data = get().data;
    set({ data: { ...data, [key]: fn(data[key] as { id: string }[]) } as PortfolioData });
  }

  function auth(): SupabaseClient["auth"] {
    const db = getSupabase();
    if (!db) throw new Error("Login ainda não configurado neste site.");
    return db.auth;
  }

  return {
    subscribe: store.subscribe,
    getSnapshot: get,
    getServerSnapshot: () => initial,
    actions,
  };
}

function redirectUrl() {
  return `${window.location.origin}${withBase("/")}?aba=carteira`;
}

/** Mensagens do Supabase Auth em português. */
function authMessage(m: string): string {
  const s = m.toLowerCase();
  if (s.includes("invalid login credentials")) return "E-mail ou senha incorretos.";
  if (s.includes("email not confirmed")) return "Confirme seu e-mail pelo link que enviamos antes de entrar.";
  if (s.includes("already registered") || s.includes("already been registered")) return "Este e-mail já tem conta. Use “Entrar”.";
  if (s.includes("password should be") || s.includes("weak")) return "Senha fraca: use ao menos 8 caracteres, com letras e números.";
  if (s.includes("rate limit") || s.includes("security purposes")) return "Muitas tentativas seguidas. Aguarde um minuto e tente de novo.";
  if (s.includes("unable to validate email") || s.includes("invalid email")) return "E-mail inválido.";
  if (s.includes("provider is not enabled")) return "Login com Google ainda não foi ativado no Supabase.";
  if (s.includes("same as the old")) return "A nova senha precisa ser diferente da anterior.";
  return m;
}

export const portfolioStore = createPortfolioStore();
export const portfolioActions = portfolioStore.actions;
export { supabaseConfigured };
