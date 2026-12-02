import { mapLimit } from "@/lib/market/real/yahoo";
import type { LiveQuote } from "@/lib/portfolio/types";
import { fetchQuote, SYMBOL_RE } from "@/lib/portfolio/server/yahoo";
import { badRequest, cachedJson } from "@/lib/portfolio/server/http";


const MAX = 80;

/** Cotação atual dos ativos da carteira e do dólar: ?s=PETR4.SA,AAPL,BTC-USD */
export async function GET(request: Request) {
  const list = (new URL(request.url).searchParams.get("s") ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const symbols = [...new Set([...list, "BRL=X"])];
  if (symbols.length > MAX + 1 || symbols.some((s) => !SYMBOL_RE.test(s))) return badRequest("Lista de ativos inválida.");

  const quotes: Record<string, LiveQuote> = {};
  const failed: string[] = [];
  await mapLimit(symbols, 6, async (s) => {
    try {
      quotes[s] = await fetchQuote(s);
    } catch {
      failed.push(s);
    }
  });
  const fx = quotes["BRL=X"]?.price ?? null;
  delete quotes["BRL=X"];
  return cachedJson({ quotes, fx, failed, fetchedAt: Date.now() }, 30);
}
