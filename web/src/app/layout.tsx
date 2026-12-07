import type { Metadata, Viewport } from "next";
import { Commissioner } from "next/font/google";
import "./globals.css";

const commissioner = Commissioner({
  subsets: ["latin"],
  axes: ["FLAR"],
  variable: "--font-commissioner",
  display: "swap",
});

const description = "It watches your perps on Phoenix and calls you before you get liquidated. Press 1 and it cuts the position for you.";

const address = process.env.PUBLIC_BASE_URL;

export const metadata: Metadata = {
  ...(address && { metadataBase: new URL(address) }),
  title: "Margin Call",
  description,
  openGraph: { title: "Margin Call", description, type: "website" },
  twitter: { card: "summary_large_image", title: "Margin Call", description },
};

export const viewport: Viewport = {
  themeColor: "#071033",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={commissioner.variable}>
      <body>{children}</body>
    </html>
  );
}
