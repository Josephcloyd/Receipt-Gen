import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegistration } from "@/components/pwa/ServiceWorkerRegistration";
import { INTRO_SPLASH_SCRIPT } from "@/lib/intro-splash/intro-splash";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Receipt Generator: free, branded receipts with your signature",
  description:
    "Make professional receipts with your logo, header, footer and signature. Live preview, print or save as PDF. Free, and nothing leaves your browser.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f1efe8",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the intro splash script may add a class to <html> before hydration.
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        {/* Static string from our own constants, no user input. */}
        <script dangerouslySetInnerHTML={{ __html: INTRO_SPLASH_SCRIPT }} />
      </head>
      <body>
        {children}
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
