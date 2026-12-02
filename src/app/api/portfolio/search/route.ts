import { searchAssets } from "@/lib/portfolio/server/yahoo";
import { badRequest, cachedJson } from "@/lib/portfolio/server/http";


/** Busca de ativos para o cadastro: ações, FIIs, ETFs e BDRs da B3, EUA e cripto. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2 || q.length > 40) return badRequest("Digite ao menos 2 caracteres.");
  try {
    return cachedJson({ results: await searchAssets(q) }, 3_600);
  } catch (error) {
    console.warn("[portfolio/search]", error instanceof Error ? error.message : error);
    return Response.json({ results: [], error: "Busca indisponível no momento." }, { status: 502 });
  }
}
