import type { Metadata } from "next";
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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${saira.variable} ${baskerville.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
