import type { Metadata, Viewport } from "next";
import { peyda, rokh } from "./fonts";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "یوتیوب‌لرنر", template: "%s · یوتیوب‌لرنر" },
  description: "ویدیوهای آموزشی انگلیسی را به فارسی بفهمید، یاد بگیرید و زبان‌تان را تقویت کنید.",
};

export const viewport: Viewport = { themeColor: "#f1f5f8", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" className={`${peyda.variable} ${rokh.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
