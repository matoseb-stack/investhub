import type { ClassKey } from "./types";
import { CLASS_SERIES } from "./types";

/**
 * Paleta categórica validada (daltonismo e contraste) nos dois temas. Em HTML
 * use a variável CSS; no SVG do Recharts, o hex do tema ativo.
 */
export const SERIES = {
  light: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
  dark: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
} as const;

export const CHART_UI = {
  light: { grid: "#e2e8f0", axis: "#64748b", surface: "#ffffff" },
  dark: { grid: "#233047", axis: "#94a3b8", surface: "#131c2e" },
} as const;

export const seriesVar = (n: number) => `var(--series-${n})`;
export const classVar = (k: ClassKey) => seriesVar(CLASS_SERIES[k]);
export const classHex = (k: ClassKey, theme: "light" | "dark") => SERIES[theme][CLASS_SERIES[k] - 1];
