import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { BetaBanner } from "@/components/app/beta-banner";
import { MeProvider } from "@/components/app/me-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const geistSans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "PhiCanvas — Instagram content that looks like your brand", template: "%s · PhiCanvas" },
  description: "Enter your website. PhiCanvas learns your brand and creates posts, carousels and stories that look like you made them.",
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
