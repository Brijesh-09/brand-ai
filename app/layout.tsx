import type { Metadata } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { MeProvider } from "@/components/app/me-provider";
import { SiteHeader } from "@/components/app/site-header";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const geistSans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const display = Instrument_Serif({ variable: "--font-display", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: { default: "Onbrand — Instagram content that looks like your brand", template: "%s · Onbrand" },
  description: "Enter your website. We learn your brand and design scroll-stopping Instagram posts and carousels that look like you made them.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${display.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-background">
        <TooltipProvider>
          <MeProvider>
            <Suspense fallback={<div className="h-16 border-b border-border/60" />}>
              <SiteHeader />
            </Suspense>
            <main className="flex flex-1 flex-col">{children}</main>
          </MeProvider>
        </TooltipProvider>
        <Toaster position="bottom-center" theme="light" richColors />
      </body>
    </html>
  );
}
