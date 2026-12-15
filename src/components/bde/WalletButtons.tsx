import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getWalletAvailability } from "@/lib/wallet.functions";

/** "Ajouter à Google Wallet" — the button shows only once the Wallet credentials are configured. */
export function WalletButtons({ token }: { token: string | null | undefined }) {
  const fetchAvail = useServerFn(getWalletAvailability);
  const { data } = useQuery({
    queryKey: ["wallet-availability"],
    queryFn: () => fetchAvail(),
    staleTime: 600_000,
  });
  if (!token || !data || !data.google) return null;
  const cls =
    "press inline-flex h-11 w-full items-center justify-center rounded-xl bg-black px-4 text-sm font-semibold text-white";
  return (
    <div className="grid w-full max-w-[260px] gap-2">
      <a href={`/api/wallet/google/${encodeURIComponent(token)}`} className={cls}>
        Ajouter à Google Wallet
      </a>
    </div>
  );
}
