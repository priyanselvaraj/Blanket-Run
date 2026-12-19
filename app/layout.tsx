import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Blanket Run — Winter Relief Logistics",
  description:
    "Coordinate winter blanket and jacket donations between collection points and shelters with atomic race-condition protection.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f4f7fb] text-slate-900">
        {children}
      </body>
    </html>
  );
}
