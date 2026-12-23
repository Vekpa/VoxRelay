import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VoxRelay Dashboard",
  description: "AI receptionist dashboard",
  icons: {
    icon: "/voxrelay-mark-brand.svg",
    shortcut: "/voxrelay-mark-brand.svg",
    apple: "/voxrelay-mark-brand.svg"
  }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hr">
      <body>{children}</body>
    </html>
  );
}
