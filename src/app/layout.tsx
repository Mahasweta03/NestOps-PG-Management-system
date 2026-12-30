import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { LoaderCover } from "@/components/ui/LoadingSpinner";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });

export const metadata: Metadata = {
  title: "NestOps — Smart PG Management",
  description: "Manage tenants, rooms, rent, KYC, maintenance and visitors in one place.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={jakarta.variable}>
      <body>
        {children}
        <LoaderCover fullScreen />
      </body>
    </html>
  );
}
