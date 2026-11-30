import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "vHouse — Roma Real Estate Intelligence",
  description:
    "Piattaforma privata di intelligence immobiliare, Opportunity Radar, Market Intelligence e CRM per agenti immobiliari a Roma e provincia.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="it"
      className={`${jakarta.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#F4F7FA] text-slate-900 selection:bg-teal-500/20 selection:text-teal-900">
        {children}
      </body>
    </html>
  );
}
