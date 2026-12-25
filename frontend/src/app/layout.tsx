import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SiteHeader } from "@/components/layout/site-header";
import { Providers } from "@/components/providers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  title: {
    default: "Krikbuzz Live — Every ball. Every moment.",
    template: "%s · Krikbuzz Live",
  },
  description:
    "Live cricket scores, ball-by-ball commentary and a matchday fan stand.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable} h-full`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(()=>{try{const k="krikbuzz-theme",s=localStorage.getItem(k),t=s==="light"||s==="dark"?s:matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.theme=t}catch{document.documentElement.dataset.theme="dark"}})();`,
          }}
        />
      </head>
      <body>
        <Providers>
          <SiteHeader />
          <div className="app-content">{children}</div>
          <footer className="site-footer">
            <span>© Krikbuzz Live</span>
            <span>Every ball. Every moment.</span>
            <span>Scores are supplied by the match service.</span>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
