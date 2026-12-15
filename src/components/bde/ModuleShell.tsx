import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "@/components/bde/SiteHeader";

export function ModuleShell({
  title,
  intro,
  aside,
  children,
}: {
  index?: string;
  eyebrow?: string;
  title: string;
  intro?: string;
  /** Optional action or summary shown at the right of the title on desktop. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="workspace-shell min-h-screen">
      <SiteHeader />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="reveal grid gap-4 pb-6 pt-7 sm:pb-8 sm:pt-10 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <h1 className="text-balance font-heading text-3xl font-semibold leading-[1.04] tracking-[-0.03em] text-foreground sm:text-4xl">
              {title}
            </h1>
            {intro ? (
              <p className="mt-2 max-w-[60ch] text-pretty text-base leading-relaxed text-muted-foreground">
                {intro}
              </p>
            ) : null}
          </div>
          {aside ? <div className="lg:col-span-4 lg:justify-self-end">{aside}</div> : null}
        </div>
        <div
          className="reveal space-y-8 pb-14 sm:space-y-10 sm:pb-20"
          style={{ animationDelay: "80ms" }}
        >
          {children}
        </div>
      </div>
      <SiteFooter />
    </main>
  );
}

/** Section heading used inside pages: one size, optional link on the right. */
export function SectionTitle({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {title}
        </h2>
        {children ? <p className="mt-2 max-w-[60ch] text-muted-foreground">{children}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/** Calm empty state with at most one action. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-xl bg-muted/60 px-6 py-10 sm:px-10">
      <p className="text-lg font-medium text-foreground">{title}</p>
      {children ? <p className="mt-2 max-w-[55ch] text-muted-foreground">{children}</p> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

export function MemberBadge({ member, bde = false }: { member: boolean; bde?: boolean }) {
  if (bde)
    return (
      <span className="inline-flex items-center rounded-md bg-foreground px-2 py-0.5 text-xs font-medium text-background">
        Membre BDE
      </span>
    );
  return member ? (
    <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
      Adhérent
    </span>
  ) : (
    <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
      Non adhérent
    </span>
  );
}
