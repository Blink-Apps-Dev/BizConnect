import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        slate: {
          50: "#0b111d",
          100: "#111928",
          200: "#1b2637",
          300: "#2d3d56",
          400: "#6d7e95",
          500: "#9aaabd",
          600: "#c3cede",
          700: "#d9e2ef",
          800: "#e8eef8",
          900: "#f3f7fc",
          950: "#05080f",
        },
        gray: {
          50: "#0b111d",
          100: "#111928",
          200: "#1b2637",
          300: "#2d3d56",
          400: "#6d7e95",
          500: "#9aaabd",
          600: "#c3cede",
          700: "#d9e2ef",
          800: "#e8eef8",
          900: "#f3f7fc",
          950: "#05080f",
        },
        zinc: {
          50: "#0b111d",
          100: "#111928",
          200: "#1b2637",
          300: "#2d3d56",
          400: "#6d7e95",
          500: "#9aaabd",
          600: "#c3cede",
          700: "#d9e2ef",
          800: "#e8eef8",
          900: "#f3f7fc",
          950: "#05080f",
        },
        canvas: {
          DEFAULT: "#05080f",
          deep: "#03060c",
        },
        surface: {
          DEFAULT: "#0b111d",
          raised: "#111928",
          sunken: "#070d17",
        },
        foreground: {
          primary: "#e8eef8",
          secondary: "#c3cede",
          muted: "#9aaabd",
          faint: "#6d7e95",
          inverse: "#071018",
        },
        border: {
          DEFAULT: "#1b2637",
          subtle: "#152031",
          strong: "#2d3d56",
          interactive: "#3a5070",
        },
        accent: {
          DEFAULT: "#6366f1",
          hover: "#818cf8",
          text: "#b4bcff",
          soft: "#161f38",
          ring: "#5d6cff",
        },
        success: {
          DEFAULT: "#10b981",
          text: "#34d399",
          soft: "#0a241f",
          border: "#195847",
        },
        warning: {
          DEFAULT: "#f59e0b",
          text: "#fbbf24",
          soft: "#291b09",
          border: "#674713",
        },
        danger: {
          DEFAULT: "#e11d48",
          text: "#fb7185",
          soft: "#2b1018",
          border: "#6d2438",
        },
        info: {
          text: "#7dd3fc",
          soft: "#082333",
        },
      },
      borderColor: {
        DEFAULT: "#1b2637",
      },
      boxShadow: {
        card: "0 10px 30px -18px rgba(0, 0, 0, 0.85)",
        elevated: "0 18px 48px -24px rgba(0, 0, 0, 0.9)",
        floating: "0 24px 70px -28px rgba(0, 0, 0, 0.92)",
        focus: "0 0 0 2px rgba(99, 102, 241, 0.28)",
        inset: "inset 0 1px 2px rgba(0, 0, 0, 0.36)",
      },
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "sans-serif",
        ],
        display: [
          "Plus Jakarta Sans",
          "Inter",
          "system-ui",
          "sans-serif",
        ],
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(12px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.35s ease-out both",
      },
    },
  },
  plugins: [],
};

export default config;
