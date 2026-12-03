import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { ConfigError } from "@/components/app/config-error";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { APP_NAME } from "@/lib/app-name";
import { getEnvProblems } from "@/server/env";
import "./globals.css";

const inter = Inter({ variable: "--font-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: "Design snagging: check the built app against its Figma designs.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const problems = getEnvProblems();
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <TooltipProvider>{problems ? <ConfigError problems={problems} /> : children}</TooltipProvider>
        <Toaster position="bottom-center" />
      </body>
    </html>
  );
}
