import type { Config } from "tailwindcss";
export default {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: { extend: { colors: {
    bg: "rgb(var(--bg) / <alpha-value>)", panel: "rgb(var(--panel) / <alpha-value>)", panel2: "rgb(var(--panel2) / <alpha-value>)",
    line: "rgb(var(--line) / <alpha-value>)", ink: "rgb(var(--ink) / <alpha-value>)", mute: "rgb(var(--mute) / <alpha-value>)",
    brand: "rgb(var(--brand) / <alpha-value>)",
  }, fontFamily: { sans: ["var(--font-text)", "system-ui", "sans-serif"], display: ["var(--font-display)", "var(--font-text)", "sans-serif"] } } },
  plugins: [],
} satisfies Config;
