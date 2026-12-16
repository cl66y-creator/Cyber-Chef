import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Cyber Chef",
    template: "%s · Cyber Chef",
  },
  description:
    "Cyber Chef is a browser-based cybersecurity workbench: encode, decode, hash, parse and analyse data with chained recipes, plus an integrated AI security assistant.",
  applicationName: "Cyber Chef",
  generator: "Next.js",
  keywords: ["cybersecurity", "Cyber Chef", "encode", "decode", "hashing", "forensics", "CTF", "AI assistant"],
  authors: [{ name: "Cyber Chef" }],
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    shortcut: [{ url: "/favicon.ico" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Cyber Chef",
    title: "Cyber Chef",
    description: "A browser-based cybersecurity workbench with an integrated AI assistant.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "CyberChef logo — cybersecurity workbench with an AI assistant",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Cyber Chef",
    description: "A browser-based cybersecurity workbench with an integrated AI assistant.",
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#d8efd7",
};

// Applies the saved theme and font size before paint, so dark-mode users do not see a white flash.
const themeInitScript = `(function(){try{var o=JSON.parse(window.localStorage.getItem('cyberchef:options:v1')||'{}');var t=o&&o.theme==='dark'?'dark':'light';var f=o&&(o.fontSize==='small'||o.fontSize==='large')?o.fontSize:'medium';document.documentElement.dataset.theme=t;document.documentElement.dataset.fontSize=f;}catch(e){document.documentElement.dataset.theme='light';document.documentElement.dataset.fontSize='medium';}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="light" data-font-size="medium" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
