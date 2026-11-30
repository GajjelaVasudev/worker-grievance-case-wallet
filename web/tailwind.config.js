/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Core Lilac Meadow Tokens
        "ink": "#1F212E",
        "ink-muted": "#6B7280",
        "lilac-tint": "#E8E5F7",
        "lilac-fixed": "#E6DEFF",
        "lilac-ring": "#C9BEFF",
        "canvas": "#FAF9FD",
        "surface": "#FFFFFF",
        "surface-dim": "#DAD9DD",
        "surface-low": "#F4F3F7",
        "surface-container": "#EEEDF1",
        "surface-high": "#E8E8EC",

        // Interactive & Secondary Violets
        "violet-action": "#6366F1",
        "violet-deep": "#7C3AED",
        "violet-label": "#483795",

        // Semantic Status Colours (truthful meaning only)
        "success-fill": "#E6F4EA",
        "success-ink": "#137333",
        "success-mint": "#A7F2CE",
        "warning-fill": "#FEE2E2",
        "warning-ink": "#B91C1C",
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
      borderRadius: {
        "2xl": "1.25rem",
        "3xl": "1.5rem",
      },
      boxShadow: {
        "lilac-sm": "0 4px 16px -4px rgba(31, 33, 46, 0.06)",
        "lilac-card": "0 10px 30px -10px rgba(157, 141, 241, 0.16)",
        "lilac-hub": "0 12px 28px -6px rgba(31, 33, 46, 0.24)",
        "lilac-nav": "0 -4px 20px rgba(31, 33, 46, 0.06)",
      },
    },
  },
  plugins: [],
};
