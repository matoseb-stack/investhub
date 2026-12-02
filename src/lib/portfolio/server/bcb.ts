import "server-only";
import type { DatedValue } from "../types";

/**
 * Séries do Banco Central (SGS): CDI diário (12), Selic diária (11) e IPCA
 * mensal (433). Séries diárias aceitam no máximo 10 anos por consulta.
 */
const SGS = "https://api.bcb.gov.br/dados/serie/bcdata.sgs";

const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const iso = (br: string) => `${br.slice(6, 10)}-${br.slice(3, 5)}-${br.slice(0, 2)}`;

async function sgs(code: number, from: string, to: string): Promise<DatedValue[]> {
  const url = `${SGS}.${code}/dados?formato=json&dataInicial=${br(from)}&dataFinal=${br(to)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000), next: { revalidate: 21_600 } });
  if (res.status === 404) return []; // janela sem dados
  if (!res.ok) throw new Error(`Banco Central respondeu ${res.status} (série ${code})`);
  const rows = (await res.json()) as { data: string; valor: string }[];
  return rows.map((r) => ({ date: iso(r.data), value: Number(r.valor) })).filter((r) => Number.isFinite(r.value));
}

/** Série completa de `from` até hoje, em janelas de até 10 anos (de 1º de janeiro, para o cache). */
export async function fetchSgs(code: number, from: string, today: string): Promise<DatedValue[]> {
  const startYear = Number(from.slice(0, 4));
  const endYear = Number(today.slice(0, 4));
  const windows: [string, string][] = [];
  for (let y = startYear; y <= endYear; y += 10) {
    const last = Math.min(y + 9, endYear);
    windows.push([`${y}-01-01`, last === endYear ? today : `${last}-12-31`]);
  }
  const parts = await Promise.all(windows.map(([a, b]) => sgs(code, a, b)));
  return parts.flat().filter((p) => p.date >= from);
}
