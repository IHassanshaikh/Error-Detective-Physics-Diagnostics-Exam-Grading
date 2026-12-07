import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Error Detective — Assessment & Mistake Analytics",
  description:
    "AI-powered solution diagnostics for physics, maths and statistics, transparent question-wise examiner marking, and Mistake DNA learning analytics.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body suppressHydrationWarning className="min-h-full bg-[#F7F8FA] text-[#17212B] flex flex-col">
        {children}
      </body>
    </html>
  );
}
