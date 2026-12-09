import Link from "next/link";
import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/app-name";

/** App shell top bar. Later prompts pass project/step controls as children. */
export function TopBar({ children, right }: { children?: ReactNode; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-4 border-b bg-white px-4">
      <Link href="/" className="font-semibold tracking-tight">
        {APP_NAME}
      </Link>
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      {right ? <div className="flex items-center gap-2">{right}</div> : null}
    </header>
  );
}

/** `center` sits after the app name (e.g. the compact journey). */
export function PageShell({ children, right, center }: { children: ReactNode; right?: ReactNode; center?: ReactNode }) {
  return (
    <>
      <TopBar right={right}>{center}</TopBar>
      <main className="mx-auto w-full max-w-5xl flex-1 p-6">{children}</main>
    </>
  );
}
