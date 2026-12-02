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

export const metadata: Metadata = {
  metadataBase: new URL("https://proyecto-asistenciasafemec-ten.vercel.app"),
  title: "Sistema de Asistencia AFEMEC",
  description: "Plataforma de control de marcaciones para funcionarios",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "128x128" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    shortcut: "/icon-192.png",
    apple: "/icon-192.png",
  },
  openGraph: {
    title: "Sistema de Asistencia AFEMEC",
    description: "Plataforma de control de marcaciones para funcionarios",
    url: "https://proyecto-asistenciasafemec-ten.vercel.app",
    siteName: "Sistema de Asistencia AFEMEC",
    locale: "es_PY",
    type: "website",
    images: [
      {
        url: "/icon-512.png",
        width: 512,
        height: 512,
        alt: "Logo AFEMEC",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "Sistema de Asistencia AFEMEC",
    description: "Plataforma de control de marcaciones para funcionarios",
    images: ["/icon-512.png"],
  },
  appleWebApp: {
    title: "Asistencia AFEMEC",
    statusBarStyle: "default",
    capable: true,
  },
};

import IntroSplash from "@/components/IntroSplash";
import PwaRegister from "@/components/PwaRegister";
import InstallPrompt from "@/components/InstallPrompt";

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__pwaPrompt=e;});`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <PwaRegister />
        <IntroSplash />
        <InstallPrompt />
        {children}
      </body>
    </html>
  );
}

