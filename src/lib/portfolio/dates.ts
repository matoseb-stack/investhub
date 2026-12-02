/** Datas "AAAA-MM-DD" tratadas em UTC (sem fuso: comparação lexicográfica funciona). */

const DAY = 86_400_000;

export const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
export const toIso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => toIso(new Date(toDate(iso).getTime() + n * DAY));
export const monthKey = (iso: string) => iso.slice(0, 7);
export const isWeekday = (iso: string) => {
  const d = toDate(iso).getUTCDay();
  return d !== 0 && d !== 6;
};

/** Hoje no fuso de Brasília. */
export function todayBrt(now = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
}

/** Dias úteis (seg–sex) de `from` a `to`, inclusive. */
export function weekdays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWeekday(d)) out.push(d);
  return out;
}

/** Dias corridos entre duas datas. */
export const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / DAY);

/** Último valor com data <= `date` numa série ordenada (busca binária). */
export function valueAt(series: { date: string; value: number }[], date: string): number | undefined {
  let lo = 0;
  let hi = series.length - 1;
  let found: number | undefined;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].date <= date) {
      found = series[mid].value;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}
