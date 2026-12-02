import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente do Supabase no navegador. A chave pública (anon/publishable) pode
 * ficar no site: quem protege os dados são as políticas de RLS do banco
 * (supabase/migrations). Sem as variáveis, a carteira funciona só neste aparelho.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | null = null;

export const supabaseConfigured = Boolean(url && key);

/** Login com Google aparece só depois de configurado no painel do Supabase. */
export const googleEnabled = process.env.NEXT_PUBLIC_AUTH_GOOGLE === "1";

export function getSupabase(): SupabaseClient | null {
  if (!supabaseConfigured || typeof window === "undefined") return null;
  client ??= createClient(url!, key!, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
  });
  return client;
}
