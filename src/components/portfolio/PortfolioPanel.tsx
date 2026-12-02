"use client";

import { useCallback, useEffect, useState } from "react";
import { usePortfolio } from "@/hooks/usePortfolio";
import { usePortfolioView } from "@/hooks/usePortfolioView";
import { portfolioActions } from "@/lib/portfolio/store";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/Icon";
import { AllocationView } from "./AllocationView";
import { AssetsView } from "./AssetsView";
import { AuthCard, NewPasswordCard } from "./AuthCard";
import { DividendsView } from "./DividendsView";
import { FixedIncomeForm, IncomeForm, TradeForm } from "./EntryForms";
import { PerformanceView } from "./PerformanceView";
import { SummaryView } from "./SummaryView";
import { TransactionsView, type EditTarget } from "./TransactionsView";
import { EmptyState, ErrorText, GhostButton, Modal, PrimaryButton, Segmented } from "./ui";

const VIEWS = [
  { id: "resumo", label: "Resumo" },
  { id: "ativos", label: "Ativos" },
  { id: "lancamentos", label: "Lançamentos" },
  { id: "rentabilidade", label: "Rentabilidade" },
  { id: "proventos", label: "Proventos" },
  { id: "alocacao", label: "Alocação" },
] as const;
type ViewId = (typeof VIEWS)[number]["id"];
type NewKind = "trade" | "fixed" | "income";

/** Aba "Carteira": login, carteiras do usuário e as telas de acompanhamento. */
export function PortfolioPanel() {
  const auth = usePortfolio((s) => s.auth);
  useEffect(() => {
    portfolioActions.setPanelOpen(true);
    return () => portfolioActions.setPanelOpen(false);
  }, []);
  if (auth.status === "loading") return <div className="card h-64 animate-pulse" aria-busy aria-label="Carregando carteira" />;
  if (auth.recovery) return <NewPasswordCard />;
  if (auth.status === "signed_out") return <AuthCard />;
  return <PortfolioApp />;
}

function PortfolioApp() {
  const status = usePortfolio((s) => s.status);
  const error = usePortfolio((s) => s.error);
  const local = usePortfolio((s) => s.auth.status === "local");
  const data = usePortfolio((s) => s.data);
  const marketLoading = usePortfolio((s) => s.market.loading);
  const view = usePortfolioView();
  const [tab, setTab] = useState<ViewId>("resumo");
  const [creating, setCreating] = useState<NewKind | null>(null);
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const close = useCallback(() => {
    setCreating(null);
    setEditing(null);
  }, []);

  const editTrade = editing?.table === "trades" ? data.trades.find((t) => t.id === editing.id) : undefined;
  const editFixed = editing?.table === "fixed_income" ? data.fixedIncome.find((t) => t.id === editing.id) : undefined;
  const editIncome = editing?.table === "incomes" ? data.incomes.find((t) => t.id === editing.id) : undefined;

  return (
    <div className="flex flex-col gap-5">
      <Toolbar onNew={() => setCreating("trade")} />
      {local && (
        <p className="flex gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          <Icon name="info" className="mt-0.5 size-4 shrink-0" />
          Login ainda não configurado neste site: a carteira fica salva só neste navegador.
        </p>
      )}
      <ImportBanner />
      <ErrorText>{status === "error" && error}</ErrorText>

      {status === "loading" && !data.trades.length ? (
        <div className="grid gap-3 sm:grid-cols-3" aria-busy aria-label="Carregando lançamentos">
          {[0, 1, 2].map((i) => <div key={i} className="card h-28 animate-pulse" />)}
        </div>
      ) : view.empty ? (
        <EmptyState
          title="Sua carteira está vazia"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <PrimaryButton type="button" onClick={() => setCreating("trade")}>
                <Icon name="plus" className="size-4" /> Adicionar compra
              </PrimaryButton>
              <GhostButton type="button" onClick={() => setCreating("fixed")}>Adicionar renda fixa</GhostButton>
            </div>
          }
        >
          Cadastre suas compras de ações, FIIs, ETFs, BDRs, ativos americanos e cripto, e seus títulos de renda fixa. Preço médio, lucro, rentabilidade e proventos são calculados sozinhos.
        </EmptyState>
      ) : (
        <>
          <nav aria-label="Telas da carteira" className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                aria-current={tab === v.id ? "page" : undefined}
                onClick={() => setTab(v.id)}
                className={cn(
                  "shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                  tab === v.id ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg",
                )}
              >
                {v.label}
              </button>
            ))}
            {marketLoading && <span className="ml-auto self-center text-xs text-subtle">Atualizando cotações…</span>}
          </nav>
          {tab === "resumo" && <SummaryView view={view} onSeeAssets={() => setTab("ativos")} />}
          {tab === "ativos" && <AssetsView view={view} onEditFixed={(id) => setEditing({ table: "fixed_income", id })} />}
          {tab === "lancamentos" && <TransactionsView onEdit={setEditing} onNew={() => setCreating("trade")} />}
          {tab === "rentabilidade" && <PerformanceView view={view} />}
          {tab === "proventos" && <DividendsView view={view} />}
          {tab === "alocacao" && <AllocationView view={view} />}
        </>
      )}
      <p className="text-xs text-subtle">
        Cotações do Yahoo Finance (B3 com atraso de até 15 min), CDI/Selic/IPCA do Banco Central. Valores brutos, sem IR. Informações para acompanhamento; não são recomendação de investimento.
      </p>

      <Modal open={creating !== null} title="Novo lançamento" onClose={close}>
        {creating && (
          <>
            <div className="px-5 pt-4">
              <Segmented
                label="O que você quer lançar"
                value={creating}
                onChange={setCreating}
                options={[
                  { id: "trade", label: "Ações, FIIs, EUA, cripto" },
                  { id: "fixed", label: "Renda fixa" },
                  { id: "income", label: "Provento" },
                ]}
              />
            </div>
            {creating === "trade" && <TradeForm key="t" onDone={close} />}
            {creating === "fixed" && <FixedIncomeForm key="f" onDone={close} />}
            {creating === "income" && <IncomeForm key="i" onDone={close} />}
          </>
        )}
      </Modal>
      <Modal open={editing !== null} title="Editar lançamento" onClose={close}>
        {editTrade && <TradeForm initial={editTrade} onDone={close} />}
        {editFixed && <FixedIncomeForm initial={editFixed} onDone={close} />}
        {editIncome && <IncomeForm initial={editIncome} onDone={close} />}
      </Modal>
    </div>
  );
}

/** Seletor de carteira, novo lançamento e conta. */
function Toolbar({ onNew }: { onNew: () => void }) {
  const portfolios = usePortfolio((s) => s.portfolios);
  const currentId = usePortfolio((s) => s.currentId);
  const auth = usePortfolio((s) => s.auth);
  const [managing, setManaging] = useState(false);
  const current = portfolios.find((p) => p.id === currentId);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor="carteira-atual">Carteira</label>
      <select
        id="carteira-atual"
        value={currentId ?? ""}
        onChange={(e) => void portfolioActions.selectPortfolio(e.target.value)}
        className="max-w-[60vw] rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold outline-none focus:border-accent"
      >
        {portfolios.map((p) => (
          <option key={p.id} value={p.id}>{p.name}</option>
        ))}
      </select>
      <GhostButton type="button" onClick={() => setManaging(true)} aria-label="Gerenciar carteiras">
        <Icon name="pencil" className="size-4" />
        <span className="hidden sm:inline">Carteiras</span>
      </GhostButton>
      <div className="ml-auto flex items-center gap-2">
        {auth.status === "signed_in" && (
          <span className="hidden max-w-48 truncate text-xs text-muted sm:inline" title={auth.email}>
            {auth.name || auth.email}
          </span>
        )}
        {auth.status === "signed_in" && (
          <GhostButton type="button" onClick={() => void portfolioActions.signOut()} aria-label="Sair da conta">
            <Icon name="logout" className="size-4" />
            <span className="hidden sm:inline">Sair</span>
          </GhostButton>
        )}
        <PrimaryButton type="button" onClick={onNew}>
          <Icon name="plus" className="size-4" /> Lançar
        </PrimaryButton>
      </div>
      <Modal open={managing} title="Minhas carteiras" onClose={() => setManaging(false)}>
        {managing && <ManagePortfolios currentName={current?.name ?? ""} onDone={() => setManaging(false)} />}
      </Modal>
    </div>
  );
}

function ManagePortfolios({ currentName, onDone }: { currentName: string; onDone: () => void }) {
  const portfolios = usePortfolio((s) => s.portfolios);
  const currentId = usePortfolio((s) => s.currentId);
  const [name, setName] = useState(currentName);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-5 p-5">
      <form className="flex flex-col gap-2" onSubmit={(e) => (e.preventDefault(), run(() => portfolioActions.renamePortfolio(currentId!, name)))}>
        <span className="text-xs font-medium text-muted">Renomear a carteira atual</span>
        <div className="flex gap-2">
          <input className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-[16px] outline-none focus:border-accent sm:text-sm" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} required />
          <GhostButton type="submit" disabled={busy}>Salvar</GhostButton>
        </div>
      </form>
      <form className="flex flex-col gap-2" onSubmit={(e) => (e.preventDefault(), run(async () => { await portfolioActions.createPortfolio(newName); onDone(); }))}>
        <span className="text-xs font-medium text-muted">Criar outra carteira (ex.: aposentadoria, filhos)</span>
        <div className="flex gap-2">
          <input className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-[16px] outline-none focus:border-accent sm:text-sm" value={newName} maxLength={60} placeholder="Nome da nova carteira" onChange={(e) => setNewName(e.target.value)} required />
          <PrimaryButton type="submit" busy={busy}>Criar</PrimaryButton>
        </div>
      </form>
      {portfolios.length > 1 && (
        <button
          type="button"
          className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-down hover:underline"
          onClick={() => {
            if (window.confirm(`Excluir a carteira "${currentName}" e todos os lançamentos dela? Isso não pode ser desfeito.`)) void run(async () => { await portfolioActions.deletePortfolio(currentId!); onDone(); });
          }}
        >
          <Icon name="trash" className="size-4" /> Excluir a carteira atual
        </button>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

function ImportBanner() {
  const can = usePortfolio((s) => s.canImportLocal);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!can) return null;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-accent/30 bg-accent-soft px-4 py-3 text-sm sm:flex-row sm:items-center">
      <p className="flex-1 text-fg">Encontramos uma carteira salva neste navegador. Quer levá-la para a sua conta?</p>
      <div className="flex gap-2">
        <GhostButton type="button" onClick={() => portfolioActions.dismissImport()}>Agora não</GhostButton>
        <PrimaryButton
          type="button"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await portfolioActions.importLocal();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Não foi possível importar.");
            } finally {
              setBusy(false);
            }
          }}
        >
          Importar para a conta
        </PrimaryButton>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
