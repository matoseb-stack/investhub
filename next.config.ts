import type { NextConfig } from "next";

/**
 * Deploy na Vercel (ou `npm start`): servidor Next com rotas de API para
 * cotações, notícias e a carteira do usuário. NEXT_PUBLIC_BASE_PATH é opcional
 * (subpasta, ex.: "/investhub").
 */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  basePath,
  turbopack: { root: process.cwd() },
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] }];
  },
};

export default nextConfig;
