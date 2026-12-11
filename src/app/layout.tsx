import type { Metadata } from "next";
import { Bricolage_Grotesque, JetBrains_Mono, Noto_Sans, Public_Sans } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const publicSans = Public_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const notoSans = Noto_Sans({
  subsets: ["latin", "devanagari"],
  variable: "--font-noto-sans",
  display: "swap",
});

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const appUrl = process.env.APP_BASE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: "Kivi Health | Online Appointment Booking for Multi-Speciality Clinics",
    template: "%s | Kivi Health",
  },
  description:
    "Online appointment scheduling built for dental, physiotherapy, dermatology and multi-location healthcare clinics across Dubai and India.",
  openGraph: {
    type: "website",
    siteName: "Kivi Health",
    title: "Kivi Health Booking Platform",
    description:
      "Multi-clinic appointment booking, website widget embedding and isolated clinic workspaces for healthcare groups across Dubai and India.",
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: "Kivi Health Booking Platform",
    description:
      "Online appointment booking built for dental, physiotherapy, dermatology and multi-location clinics across Dubai and India.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${publicSans.variable} ${notoSans.variable} ${bricolage.variable} ${jetbrainsMono.variable}`}>
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[#0B2E2B] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Skip to main content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
