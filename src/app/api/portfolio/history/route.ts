import { fetchHistory, NotFound, SYMBOL_RE } from "@/lib/portfolio/server/yahoo";
import { badRequest, cachedJson, ISO_DATE } from "@/lib/portfolio/server/http";


/** Fechamentos diários, proventos e desdobramentos de um ativo desde ?from=AAAA-MM-DD. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const symbol = (params.get("s") ?? "").toUpperCase();
  const from = params.get("from") ?? "";
  if (!SYMBOL_RE.test(symbol) || !ISO_DATE.test(from)) return badRequest("Parâmetros inválidos.");
  try {
    const h = await fetchHistory(symbol, from);
    // Uma semana antes da data pedida, para ter o fechamento anterior à 1ª compra.
    const start = new Date(Date.parse(`${from}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
    const keep = h.dates.map((d) => d >= start);
    return cachedJson(
      { ...h, dates: h.dates.filter((_, i) => keep[i]), closes: h.closes.filter((_, i) => keep[i]) },
      3_600,
    );
  } catch (error) {
    if (error instanceof NotFound) return Response.json({ error: "Ativo não encontrado." }, { status: 404 });
    console.warn("[portfolio/history]", symbol, error instanceof Error ? error.message : error);
    return Response.json({ error: "Histórico indisponível no momento." }, { status: 502 });
  }
}
