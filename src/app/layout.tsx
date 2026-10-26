import type { Metadata, Viewport } from "next";
import { Libre_Baskerville, Saira } from "next/font/google";
import "./globals.css";
import { profile } from "@/content/profile";

// Saira for everything (name, text, buttons, navigation); Libre Baskerville only for the welcome title and tagline.
const saira = Saira({
  variable: "--font-saira",
  subsets: ["latin"],
});

const baskerville = Libre_Baskerville({
  variable: "--font-baskerville",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: `${profile.name} — Portfolio`,
  description: profile.tagline ?? profile.identity,
};

// Edge to edge on phones: the scene fills the screen behind the browser's glass bars (globals.css --safe-*).
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${saira.variable} ${baskerville.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
