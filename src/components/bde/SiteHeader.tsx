import { Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronDown, Instagram, Menu, Search } from "lucide-react";
import { NAV_LINKS, ticketsLink, adminLink } from "@/lib/navigation";
import { BdeLogo } from "./BdeLogo";
import { AuthButton } from "./AuthButton";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/lib/auth";

const primary = NAV_LINKS.filter((l) => l.group === "main");
const community = NAV_LINKS.filter((l) => l.group === "community");
const instagram = "https://instagram.com/bdestancannes";
export function SiteHeader() {
  const { isAdmin } = useAuth();
  const router = useRouter({ warn: false });
  const links = NAV_LINKS.filter((l) => isAdmin || l.group !== "admin");
  const [open, setOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(false);
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card">
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8 flex h-16 items-center justify-between gap-1 sm:gap-3">
        <Link to="/" aria-label="BDE Stan Cannes, accueil">
          <BdeLogo variant="horizontal" className="h-7 w-auto max-w-[150px]" />
        </Link>
        <nav className="hidden lg:flex items-center gap-5" aria-label="Navigation principale">
          {primary.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="text-sm text-muted-foreground hover:text-foreground font-medium [&.active]:text-primary data-[current=true]:text-primary"
              activeOptions={{ exact: true }}
            >
              {l.label}
            </Link>
          ))}
          <DropdownMenu>
            <DropdownMenuTrigger
              className="text-sm text-muted-foreground hover:text-foreground font-medium [&.active]:text-primary data-[current=true]:text-primary flex items-center gap-1"
              data-current={community.some((l) => l.to === router?.state?.location?.pathname)}
            >
              Vie étudiante <ChevronDown size={15} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52 p-2">
              {community.map((l) => (
                <DropdownMenuItem asChild key={l.to}>
                  <Link to={l.to} className="gap-3 py-3">
                    <l.icon size={17} />
                    {l.label}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {isAdmin && (
            <Link
              className="text-sm text-muted-foreground hover:text-foreground font-medium [&.active]:text-primary data-[current=true]:text-primary"
              to={adminLink.to}
            >
              {adminLink.label}
            </Link>
          )}
        </nav>
        <div className="flex items-center gap-1 sm:gap-3">
          <button
            className="grid size-10 place-items-center hover:text-primary"
            onClick={() => setCmdOpen(true)}
            aria-label="Recherche rapide (Cmd+K)"
          >
            <Search size={20} />
          </button>
          <Link
            to={ticketsLink.to}
            aria-label={ticketsLink.label}
            className="press inline-flex items-center gap-2 justify-center h-10 min-w-10 px-2 sm:px-3 rounded-full text-sm text-primary bg-primary/10 font-semibold"
          >
            <ticketsLink.icon size={18} />{" "}
            <span className="hidden sm:inline">{ticketsLink.label}</span>
          </Link>
          <AuthButton />
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              className="grid size-10 place-items-center lg:hidden"
              aria-label="Ouvrir le menu"
            >
              <Menu />
            </SheetTrigger>
            <SheetContent className="w-full max-w-md overflow-y-auto" aria-describedby={undefined}>
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <BdeLogo variant="horizontal" className="h-7 w-auto max-w-[150px]" />
              <nav className="mt-6" aria-label="Navigation mobile">
                {links.map((l) => (
                  <Link
                    key={l.to}
                    to={l.to}
                    onClick={() => setOpen(false)}
                    activeOptions={{ exact: true }}
                    activeProps={{ className: "text-primary" }}
                    className="flex items-center gap-3 border-b py-3 text-base font-medium"
                  >
                    <l.icon size={19} />
                    {l.label}
                  </Link>
                ))}
              </nav>
              <button
                className="mt-5 flex gap-3 py-2"
                onClick={() => {
                  setOpen(false);
                  setCmdOpen(true);
                }}
              >
                <Search />
                Accès rapide
              </button>
            </SheetContent>
          </Sheet>
        </div>
      </div>
      <CommandDialog open={cmdOpen} onOpenChange={setCmdOpen}>
        <CommandInput placeholder="Rechercher une page…" />
        <CommandList>
          <CommandEmpty>Aucun résultat.</CommandEmpty>
          <CommandGroup heading="Accès rapide">
            {links.map((l) => (
              <CommandItem
                key={l.to}
                value={l.label}
                onSelect={() => {
                  setCmdOpen(false);
                  void router?.navigate({ to: l.to });
                }}
              >
                <l.icon className="mr-2 size-4" />
                {l.label}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t bg-card">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-7">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <Link to="/" aria-label="Retour à l’accueil">
            <BdeLogo variant="horizontal" className="h-7 w-auto max-w-[150px]" />
          </Link>
          <a
            className="inline-flex items-center gap-2 text-sm font-bold"
            href={instagram}
            target="_blank"
            rel="noreferrer"
          >
            <Instagram size={18} />
            @bdestancannes <ArrowUpRight size={16} />
          </a>
        </div>
        <nav
          className="my-7 flex flex-wrap gap-x-6 gap-y-3 text-sm font-semibold"
          aria-label="Liens de bas de page"
        >
          {NAV_LINKS.filter((l) => l.to !== "/" && l.group !== "admin" && l.group !== "legal").map(
            (l) => (
              <Link key={l.to} to={l.to}>
                {l.label}
              </Link>
            ),
          )}
        </nav>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-border pt-5 text-xs text-muted-foreground">
          <p className="mr-auto max-sm:w-full">
            BDE Institut Stanislas Cannes · 2026–2027 · Développé par{" "}
            <a
              href="https://juanignacioramos.com"
              target="_blank"
              rel="noopener noreferrer author"
              className="underline underline-offset-4 hover:text-foreground transition-colors"
            >
              Juan Ignacio Ramos
            </a>
          </p>
          {NAV_LINKS.filter((l) => l.group === "legal").map((l) => (
            <Link key={l.to} to={l.to}>
              {l.label}
            </Link>
          ))}
        </div>
      </div>
    </footer>
  );
}
