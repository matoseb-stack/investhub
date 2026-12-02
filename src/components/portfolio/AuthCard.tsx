"use client";

import { useState, type FormEvent } from "react";
import { portfolioActions } from "@/lib/portfolio/store";
import { googleEnabled } from "@/lib/supabase/client";
import { Icon } from "@/components/ui/Icon";
import { ErrorText, Field, inputClass, PrimaryButton, Segmented } from "./ui";

type Mode = "entrar" | "criar" | "link" | "esqueci";

const FEATURES = [
  { icon: "wallet", title: "Toda a carteira num lugar", text: "Ações, FIIs, ETFs, BDRs, EUA, cripto e renda fixa, com preço médio e lucro em tempo real." },
  { icon: "chart", title: "Rentabilidade de verdade", text: "Retorno por cotas comparado com CDI, Ibovespa e IPCA, mês a mês." },
  { icon: "coin", title: "Proventos automáticos", text: "Dividendos, JCP e rendimentos calculados pelo histórico, com yield on cost." },
  { icon: "shield", title: "Seus dados protegidos", text: "Cada conta só enxerga a própria carteira. Nada é compartilhado." },
] as const;

/** Entrada da carteira: login, cadastro, link mágico e recuperação de senha. */
export function AuthCard() {
  const [mode, setMode] = useState<Mode>("entrar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "entrar") await portfolioActions.signIn(email.trim(), password);
      if (mode === "criar") {
        if (password.length < 8) throw new Error("Use uma senha com pelo menos 8 caracteres.");
        const { needsConfirmation } = await portfolioActions.signUp(email.trim(), password, name.trim());
        if (needsConfirmation) setNotice(`Enviamos um link de confirmação para ${email.trim()}. Abra o e-mail para ativar a conta.`);
      }
      if (mode === "link") {
        await portfolioActions.magicLink(email.trim());
        setNotice(`Pronto! Enviamos um link de acesso para ${email.trim()}.`);
      }
      if (mode === "esqueci") {
        await portfolioActions.resetPassword(email.trim());
        setNotice(`Se houver uma conta com ${email.trim()}, você vai receber um link para criar uma nova senha.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível continuar.");
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    setError(null);
    try {
      await portfolioActions.google();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível entrar com Google.");
    }
  }

  const cta = { entrar: "Entrar", criar: "Criar conta grátis", link: "Enviar link de acesso", esqueci: "Enviar link" }[mode];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_420px] lg:items-start">
      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold sm:text-xl">Acompanhe seus investimentos no InvestHub</h2>
          <p className="mt-1 text-sm text-muted">Crie sua conta grátis para cadastrar a carteira e acompanhar tudo em qualquer aparelho.</p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <li key={f.title} className="card flex gap-3 p-4">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <Icon name={f.icon} className="size-5" />
              </span>
              <div>
                <p className="text-sm font-semibold">{f.title}</p>
                <p className="text-sm text-muted">{f.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <form onSubmit={submit} className="card flex flex-col gap-4 p-5" aria-label="Acesso à carteira">
        {mode === "esqueci" ? (
          <div>
            <p className="text-base font-semibold">Recuperar senha</p>
            <p className="text-sm text-muted">Informe o e-mail da conta.</p>
          </div>
        ) : (
          <Segmented
            label="Forma de acesso"
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError(null);
              setNotice(null);
            }}
            options={[
              { id: "entrar", label: "Entrar" },
              { id: "criar", label: "Criar conta" },
              { id: "link", label: "Link por e-mail" },
            ]}
          />
        )}

        {mode === "criar" && (
          <Field label="Nome">
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={80} />
          </Field>
        )}
        <Field label="E-mail">
          <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </Field>
        {(mode === "entrar" || mode === "criar") && (
          <Field label="Senha" hint={mode === "criar" ? "Mínimo de 8 caracteres." : undefined}>
            <input
              className={inputClass}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "criar" ? "new-password" : "current-password"}
              minLength={mode === "criar" ? 8 : undefined}
              required
            />
          </Field>
        )}

        <ErrorText>{error}</ErrorText>
        {notice && (
          <p role="status" className="flex gap-2 rounded-lg bg-up-soft px-3 py-2 text-sm text-up">
            <Icon name="mail" className="mt-0.5 size-4 shrink-0" />
            {notice}
          </p>
        )}

        <PrimaryButton type="submit" busy={busy}>
          {cta}
        </PrimaryButton>

        {googleEnabled && mode !== "esqueci" && (
          <>
            <div className="flex items-center gap-3 text-xs text-subtle">
              <span className="h-px flex-1 bg-line" /> ou <span className="h-px flex-1 bg-line" />
            </div>
            <button type="button" onClick={google} className="inline-flex items-center justify-center gap-2 rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-surface-2">
              <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
                <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 01-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
                <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9h-4v3.1A12 12 0 0012 24z" />
                <path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 010-4.7V6.6h-4a12 12 0 000 10.8l4-3z" />
                <path fill="#EA4335" d="M12 4.8c1.7 0 3.3.6 4.5 1.8l3.4-3.4A12 12 0 001.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z" />
              </svg>
              Continuar com Google
            </button>
          </>
        )}

        <div className="flex justify-between text-sm">
          {mode === "esqueci" ? (
            <button type="button" className="text-accent hover:underline" onClick={() => setMode("entrar")}>
              Voltar para o login
            </button>
          ) : (
            <button type="button" className="text-accent hover:underline" onClick={() => setMode("esqueci")}>
              Esqueci minha senha
            </button>
          )}
        </div>
        <p className="text-xs text-subtle">Ao criar a conta você concorda em usar o InvestHub para fins informativos. Não é recomendação de investimento.</p>
      </form>
    </div>
  );
}

/** Depois do link de recuperação: define a nova senha. */
export function NewPasswordCard() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="card mx-auto flex max-w-md flex-col gap-4 p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          if (password.length < 8) throw new Error("Use uma senha com pelo menos 8 caracteres.");
          await portfolioActions.updatePassword(password);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Não foi possível salvar a senha.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <div>
        <p className="text-base font-semibold">Crie uma nova senha</p>
        <p className="text-sm text-muted">Você entrou pelo link de recuperação. Defina a nova senha da conta.</p>
      </div>
      <Field label="Nova senha" hint="Mínimo de 8 caracteres.">
        <input className={inputClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} required />
      </Field>
      <ErrorText>{error}</ErrorText>
      <PrimaryButton type="submit" busy={busy}>
        Salvar nova senha
      </PrimaryButton>
    </form>
  );
}
