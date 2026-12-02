"use client";

import { useSyncExternalStore } from "react";
import { portfolioStore, type PortfolioState } from "@/lib/portfolio/store";

/** Estado da carteira (sessão, lançamentos e cotações). O seletor deve devolver algo do próprio snapshot. */
export function usePortfolio<T>(selector: (s: PortfolioState) => T): T {
  return useSyncExternalStore(
    portfolioStore.subscribe,
    () => selector(portfolioStore.getSnapshot()),
    () => selector(portfolioStore.getServerSnapshot()),
  );
}
