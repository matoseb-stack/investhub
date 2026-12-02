import "server-only";

/** Resposta JSON com cache na CDN da Vercel (s-maxage) e revalidação em segundo plano. */
export function cachedJson(body: unknown, sMaxAge: number, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": `public, s-maxage=${sMaxAge}, stale-while-revalidate=${sMaxAge * 4}` },
  });
}

export const badRequest = (message: string) => Response.json({ error: message }, { status: 400 });

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
