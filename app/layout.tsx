import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { BetaBanner } from "@/components/app/beta-banner";
import { MeProvider } from "@/components/app/me-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const geistSans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

/** Public site URL for share previews: NEXT_PUBLIC_SITE_URL overrides; production defaults to the live domain. */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === "production" ? "https://phicanvas.brijeshkori.in" : "http://localhost:3000");
const TITLE = "PhiCanvas — Instagram content that looks like your brand";
const DESCRIPTION = "Enter your website. PhiCanvas learns your brand and creates posts, carousels and stories that look like you made them.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: "%s · PhiCanvas" },
  description: DESCRIPTION,
  applicationName: "PhiCanvas",
  // Share previews (the image comes from app/opengraph-image.tsx and app/twitter-image.tsx).
  openGraph: { type: "website", siteName: "PhiCanvas", title: TITLE, description: DESCRIPTION, locale: "en_US" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-background">
        <BetaBanner />
        <TooltipProvider>
          <MeProvider>
            {children}
          </MeProvider>
        </TooltipProvider>
        <Toaster position="bottom-center" theme="light" richColors />
      </body>
    </html>
  );
}
