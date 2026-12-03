import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { MeProvider } from "@/components/app/me-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const geistSans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Lumora — Instagram content that looks like your brand", template: "%s · Lumora" },
  description: "Enter your website. Lumora learns your brand and creates posts, carousels, stories and reels that look like you made them.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-background">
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
