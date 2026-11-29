import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./Providers";
import { parseAuthMode } from "@/lib/supabase/config";

// Read once on the server: "local" (default) keeps the shipped demo, while
// "supabase" activates the real email/password flow.
const AUTH_MODE = parseAuthMode(process.env.AUTH_MODE);

export const metadata: Metadata = {
  title: "BizConnect — Business Inbox for Owners, Creators and Developers",
  description:
    "A focused business workspace for enquiries, grounded replies, leads, customer history, activity and finance — with honest simulated channels and no external sending.",
  themeColor: "#05080f",
  icons: {
    icon: [
      {
        url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%234F46E5'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='central' text-anchor='middle' font-size='18' font-weight='800' font-family='system-ui' fill='%23fff'%3EB%3C/text%3E%3C/svg%3E",
        type: "image/svg+xml",
      },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark scroll-smooth">
      <body className="min-h-screen bg-canvas font-sans text-foreground-primary antialiased">
        <Providers authMode={AUTH_MODE}>{children}</Providers>
      </body>
    </html>
  );
}
