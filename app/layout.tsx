import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteUrl = "https://www.deafhub.cc";
const siteName = "DEAF|HUB Esports";
const siteDescription = "DeafHub — a community esports project for Deaf and hard of hearing players.";

const socialImagePath = "/branding/approved-2026-10-28/icon-512.png";
const socialImage = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL
  ? new URL(socialImagePath, `https://${process.env.VERCEL_URL}`).href
  : socialImagePath;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: siteName,
    template: `%s | ${siteName}`,
  },
  description: siteDescription,
  applicationName: siteName,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: siteUrl,
    title: siteName,
    siteName,
    description: siteDescription,
    images: [
      {
        url: socialImage,
        width: 512,
        height: 512,
        alt: siteName,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: siteName,
    description: siteDescription,
    images: [socialImage],
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/branding/browser-2026-10-30/favicon.ico", sizes: "16x16 32x32 48x48", type: "image/x-icon" },
      { url: "/branding/browser-2026-10-30/icon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/branding/browser-2026-10-30/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/branding/browser-2026-10-30/icon-48.png", sizes: "48x48", type: "image/png" },
    ],
    shortcut: "/branding/browser-2026-10-30/favicon.ico",
    apple: { url: "/branding/browser-2026-10-30/icon-180.png", sizes: "180x180", type: "image/png" },
  },
};

import Providers from "@/components/shared/Providers";
import Header from "@/components/shell/Header";
import BottomNav from "@/components/shell/BottomNav";
import LocalizedText from "@/components/shared/LocalizedText";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" translate="no" className="dark notranslate scroll-pb-24 md:scroll-pb-0" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground min-h-screen flex flex-col`}
      >
        <Providers>
          <a
            href="#main-content"
            className="fixed top-3 left-3 z-[60] -translate-y-[200%] rounded-lg border border-[#22D3EE] bg-background px-4 py-3 text-foreground focus:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22D3EE]"
          >
            <LocalizedText ru="Перейти к содержимому" en="Skip to main content" />
          </a>
          <Header />
          <main id="main-content" tabIndex={-1} className="flex-1 scroll-mt-16 pb-20 md:pb-0">{children}</main>
          <BottomNav />
        </Providers>
      </body>
    </html>
  );
}

