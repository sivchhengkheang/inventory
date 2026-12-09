import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { LayoutStyleProvider } from "@/components/layout/layout-style-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LAYOUT_STYLE_COOKIE, parseLayoutStyle } from "@/lib/layout-style";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "KOOMPI Stock & Service",
  description: "Hardware stock, school lab deployment, inspection and repair tracking",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const cookieStore = await cookies();
  const initialStyle = parseLayoutStyle(cookieStore.get(LAYOUT_STYLE_COOKIE)?.value);

  return (
    <html
      lang="en"
      data-layout-style={initialStyle}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground flex flex-col font-sans">
        <LayoutStyleProvider initialStyle={initialStyle}>
          <TooltipProvider>
            {children}
            <Toaster theme="light" position="bottom-right" richColors />
          </TooltipProvider>
        </LayoutStyleProvider>
      </body>
    </html>
  );
}
