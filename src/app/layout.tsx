import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import { cookies } from "next/headers";
import { LayoutStyleProvider } from "@/components/layout/layout-style-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LAYOUT_STYLE_COOKIE, parseLayoutStyle } from "@/lib/layout-style";
import "./globals.css";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.APP_URL ?? "https://inventory.public.koompi.cloud"
  ),
  title: "KOOMPI Stock & Service",
  description: "Hardware stock, school lab deployment, inspection and repair tracking",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const cookieStore = await cookies();
  const initialStyle = parseLayoutStyle(cookieStore.get(LAYOUT_STYLE_COOKIE)?.value);

  return (
    <html
      lang="en"
      data-layout-style={initialStyle}
      className={`${inter.variable} ${geistMono.variable} h-full overflow-x-hidden antialiased`}
    >
      <body className="min-h-full overflow-x-hidden bg-background text-foreground flex flex-col font-sans">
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
