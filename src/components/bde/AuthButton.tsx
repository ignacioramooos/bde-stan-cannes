import { adminLink, ticketsLink } from "@/lib/navigation";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { LogOut, ScanLine, Shield, UserRound } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { signOut } from "@/lib/supabase";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";

export function AuthButton() {
  const { session, profile, isAdmin, isAdherent, isBdeMember, loading } = useAuth();
  const navigate = useNavigate();
  const router = useRouter({ warn: false });
  const pathname = router?.state?.location?.pathname ?? "/";
  const direct = pathname === "/bal-masque" || pathname === "/afterclass";
  if (!session) {
    if (direct || pathname === "/connexion") return null;
    const redirect = pathname === "/" || pathname.startsWith("/billet/") ? undefined : pathname;
    return (
      <Link
        className="press inline-flex items-center justify-center gap-2 h-10 min-w-10 sm:px-3 rounded-full border border-border bg-card text-sm font-medium hover:bg-muted"
        to="/connexion"
        search={redirect ? { redirect } : {}}
        aria-label="Connexion"
      >
        <UserRound size={17} />
        <span className="hidden sm:block">Connexion</span>
      </Link>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="press inline-flex items-center justify-center gap-2 h-10 min-w-10 sm:px-3 rounded-full border border-border bg-card text-sm font-medium hover:bg-muted"
        aria-label="Mon compte"
        disabled={loading}
      >
        <UserRound size={17} />
        <span className="hidden max-w-24 truncate sm:block">
          {profile?.first_name || "Mon compte"}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-[90vw]">
        <DropdownMenuLabel className="break-words">
          {profile?.first_name || session.user.email}
          {(isBdeMember || isAdherent) && (
            <div className="mt-1 w-fit rounded-full px-2 py-0.5 text-xs font-medium bg-primary/10 text-primary">
              {isBdeMember ? "Membre BDE" : "Adhérent"}
            </div>
          )}
        </DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link to={ticketsLink.to}>{ticketsLink.label}</Link>
        </DropdownMenuItem>
        {isAdmin ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to={adminLink.to}>
                <Shield className="size-4 text-primary" />
                Espace BDE (Admin)
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to="/admin/scanner">
                <ScanLine className="size-4 text-primary" />
                Scanner QR entrée
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem
          onSelect={async () => {
            try {
              await signOut();
              if (!direct) await navigate({ to: "/connexion", replace: true });
            } catch {
              toast.error("Déconnexion impossible. Réessaie.");
            }
          }}
        >
          <LogOut className="size-4" />
          Déconnexion
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
