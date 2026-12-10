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

/** Tema scelto dall'utente (chiaro di default): applicato prima del disegno della pagina, senza lampi. */
const THEME_SCRIPT = `try{if(localStorage.getItem('vh-theme')==='dark'){var c=document.documentElement.classList;c.remove('theme-light');c.add('theme-dark')}}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="it"
      suppressHydrationWarning
      className={`theme-light ${jakarta.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <head>
        <meta name="theme-color" content="#f4f6f9" />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col text-slate-900">
        {children}
      </body>
    </html>
  );
}
