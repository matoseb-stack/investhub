import type { Benchmarks, DatedValue } from "@/lib/portfolio/types";
import { todayBrt } from "@/lib/portfolio/dates";
import { fetchSgs } from "@/lib/portfolio/server/bcb";
import { fetchCloses } from "@/lib/portfolio/server/yahoo";
import { badRequest, cachedJson, ISO_DATE } from "@/lib/portfolio/server/http";


/** CDI, Selic, IPCA (Banco Central), Ibovespa e dólar (Yahoo) desde ?from=AAAA-MM-DD. */
export async function GET(request: Request) {
  const from = new URL(request.url).searchParams.get("from") ?? "";
  if (!ISO_DATE.test(from) || from < "1995-01-01") return badRequest("Data inicial inválida.");
  const today = todayBrt();
  const warn = (name: string) => (error: unknown): DatedValue[] => {
    console.warn(`[portfolio/benchmarks] ${name}:`, error instanceof Error ? error.message : error);
    return [];
  };
  const [cdi, selic, ipca, ibov, usdbrl] = await Promise.all([
    fetchSgs(12, from, today).catch(warn("CDI")),
    fetchSgs(11, from, today).catch(warn("Selic")),
    fetchSgs(433, `${from.slice(0, 7)}-01`, today).catch(warn("IPCA")),
    fetchCloses("^BVSP", from).catch(warn("Ibovespa")),
    fetchCloses("BRL=X", from).catch(warn("dólar")),
  ]);
  const body: Benchmarks = { cdi, selic, ipca, ibov, usdbrl };
  return cachedJson(body, 3_600);
}
