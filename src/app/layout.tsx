import type { Metadata, Viewport } from "next";
import { AuthSessionProvider } from "@/components/auth/AuthSessionProvider";
import AppShell from "@/components/layout/AppShell";
import { OperationsProvider } from "@/components/operations/OperationsProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "PGA Operations — PT Pancaran Gemilang Abadi",
  description: "PT Pancaran Gemilang Abadi - Internal Operations Management System",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f1f38",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-canvas text-slate-900 antialiased">
        <AuthSessionProvider>
          <OperationsProvider>
            <AppShell>{children}</AppShell>
          </OperationsProvider>
        </AuthSessionProvider>
      </body>
    </html>
  );
}
