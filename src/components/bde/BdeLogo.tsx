import { useState } from "react";
import horizontal from "@/assets/bde-stan-logo-horizontal.png.asset.json";
import principal from "@/assets/bde-stan-logo-principal.png.asset.json";
import compact from "@/assets/bde-stan-logo-compact.png.asset.json";
import inverse from "@/assets/bde-stan-logo-inverse.png.asset.json";

const assetPointers = { horizontal, principal, compact, inverse } as const;

export type BdeLogoVariant = keyof typeof assetPointers;

const staticLogos: Record<BdeLogoVariant, string> = {
  horizontal: "/bde-stan-logo-horizontal.png",
  principal: "/bde-stan-logo-principal.png",
  compact: "/bde-stan-logo-compact.png",
  inverse: "/bde-stan-logo-inverse.png",
};

export function BdeLogo({
  variant = "horizontal",
  className = "",
}: {
  variant?: BdeLogoVariant;
  className?: string;
}) {
  const [useFallback, setUseFallback] = useState(false);

  // In Lovable's cloud environment, assetPointers[variant].url (/__l5e/...) is served by the proxy.
  // In standard Vite dev/build/production deployments, the static files in /public guarantee
  // instant local delivery with 0 network latency.
  const isLovableHost =
    typeof window !== "undefined" &&
    (window.location.hostname.includes("lovable.app") ||
      window.location.hostname.includes("lovableproject.com"));

  const primarySrc = isLovableHost
    ? assetPointers[variant]?.url || staticLogos[variant]
    : staticLogos[variant];

  const src = useFallback ? staticLogos[variant] : primarySrc;

  return (
    <img
      src={src}
      alt="BDE STAN Cannes"
      loading="eager"
      decoding="async"
      fetchPriority="high"
      onError={() => {
        if (!useFallback) {
          setUseFallback(true);
        }
      }}
      className={`bde-logo bde-logo-${variant} ${className}`}
    />
  );
}
