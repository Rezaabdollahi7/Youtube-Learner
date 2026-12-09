import localFont from "next/font/local";

/** Peyda — UI and body text (Persian + Latin). Files: public/fonts. */
export const peyda = localFont({
  src: [
    { path: "../../public/fonts/Peyda-Light.woff2", weight: "300", style: "normal" },
    { path: "../../public/fonts/Peyda-Regular.woff2", weight: "400", style: "normal" },
    { path: "../../public/fonts/Peyda-Medium.woff2", weight: "500", style: "normal" },
    { path: "../../public/fonts/Peyda-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "../../public/fonts/Peyda-Bold.woff2", weight: "700", style: "normal" },
    { path: "../../public/fonts/Peyda-ExtraBold.woff2", weight: "800", style: "normal" },
    { path: "../../public/fonts/Peyda-Black.woff2", weight: "900", style: "normal" },
  ],
  variable: "--font-peyda",
  display: "swap",
  fallback: ["Tahoma", "system-ui", "sans-serif"],
});

/**
 * Rokh — display headings and big numbers. Weights are mapped by file name; the
 * files' internal name tables label weights inconsistently (see DESIGN-SYSTEM.md §2.3).
 */
export const rokh = localFont({
  src: [
    { path: "../../public/fonts/Rokh-Normal.woff2", weight: "400", style: "normal" },
    { path: "../../public/fonts/Rokh-Medium.woff2", weight: "500", style: "normal" },
    { path: "../../public/fonts/Rokh-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "../../public/fonts/Rokh-Bold.woff2", weight: "700", style: "normal" },
    { path: "../../public/fonts/Rokh-ExtraBold.woff2", weight: "800", style: "normal" },
  ],
  variable: "--font-rokh",
  display: "swap",
  preload: false,
  fallback: ["var(--font-peyda)", "Tahoma", "sans-serif"],
});
