import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import {
  formatPrice,
  ORDER_STATUS_LABEL,
  ORDER_STEPS,
  validateNickname,
  type HoodieOrderRow,
  type HoodieProduct,
} from "@/lib/ticketing";

export const Route = createFileRoute("/boutique")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "Sweat BDE · Boutique BDE Stan Cannes" },
      {
        name: "description",
        content: "Commande ton sweat BDE Stan : taille, surnom au dos et suivi de commande.",
      },
      { property: "og:title", content: "Sweat BDE · Boutique BDE Stan Cannes" },
      {
        property: "og:description",
        content: "Commande ton sweat BDE Stan : taille, surnom au dos et suivi de commande.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ShopPage,
});

const db = supabase;

function ShopPage() {
  const { session, access } = useAuth();
  const qc = useQueryClient();
  const { data: products = [], isLoading } = useQuery<HoodieProduct[]>({
    queryKey: ["hoodie_products"],
    queryFn: async () => {
      const { data, error } = await db
        .from("hoodie_products")
        .select("*")
        .eq("active", true)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: orders = [] } = useQuery<HoodieOrderRow[]>({
    queryKey: ["my_orders", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await db
        .from("hoodie_orders")
        .select("*")
        .eq("user_id", session!.user.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <ModuleShell
      title="Sweat BDE"
      intro="Choisis ta taille et ton surnom au dos. Le paiement se règle auprès du BDE ; ta commande avance ensuite étape par étape."
    >
      {isLoading ? <p className="text-sm text-muted-foreground">Chargement…</p> : null}
      {!isLoading && !products.length ? (
        <p className="rounded-xl bg-muted/60 px-6 py-10 text-muted-foreground">
          Les commandes ne sont pas encore ouvertes.
        </p>
      ) : null}
      {products.map((p) => (
        <OrderForm
          key={p.id}
          product={p}
          canOrder={!!session && access === "approved"}
          signedIn={!!session}
          onDone={() => qc.invalidateQueries({ queryKey: ["my_orders"] })}
        />
      ))}
      {orders.length ? (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">Mes commandes</h2>
          {orders.map((o) => (
            <OrderTracker
              key={o.id}
              order={o}
              product={products.find((p) => p.id === o.product_id)}
              onChange={() => qc.invalidateQueries({ queryKey: ["my_orders"] })}
            />
          ))}
        </section>
      ) : null}
    </ModuleShell>
  );
}

function OrderForm({
  product,
  canOrder,
  signedIn,
  onDone,
}: {
  product: HoodieProduct;
  canOrder: boolean;
  signedIn: boolean;
  onDone: () => void;
}) {
  const { session } = useAuth();
  const [size, setSize] = useState(product.sizes[2] ?? product.sizes[0] ?? "");
  const [color, setColor] = useState(product.colors[0] ?? "");
  const [nickname, setNickname] = useState("");
  const [busy, setBusy] = useState(false);
  const nickErr = validateNickname(nickname, product.nickname_max);

  async function submit() {
    if (nickErr || !session) return;
    setBusy(true);
    const { error } = await db.from("hoodie_orders").insert({
      product_id: product.id,
      user_id: session.user.id,
      size,
      color: color || null,
      nickname: nickname.trim() || null,
    });
    setBusy(false);
    if (error) return void toast.error("Commande non enregistrée.");
    toast.success("Commande enregistrée. Règle le paiement auprès du BDE.");
    setNickname("");
    onDone();
  }

  return (
    <section className="grid gap-8 rounded-lg border border-border bg-card p-6 md:grid-cols-[1fr_1.1fr]">
      <div className="flex aspect-square items-center justify-center rounded-lg border border-border bg-muted/40">
        <div className="text-center">
          <p className="text-xs font-medium text-muted-foreground">Dos du sweat</p>
          <p className="font-display mt-4 break-all px-6 text-4xl font-bold">
            {nickname.trim() || "Ton surnom"}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            BDE STAN · {size}
            {color ? ` · ${color}` : ""}
          </p>
        </div>
      </div>
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-2xl font-semibold">{product.name}</h2>
          <p className="text-lg">{formatPrice(product.price_cents)}</p>
          {product.description ? (
            <p className="mt-1 text-sm text-muted-foreground">{product.description}</p>
          ) : null}
        </div>
        <div className="space-y-2">
          <Label>Taille</Label>
          <div className="flex flex-wrap gap-2">
            {product.sizes.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSize(s)}
                className={cn(
                  "min-w-11 rounded-md border px-3 py-2 text-sm",
                  s === size
                    ? "border-foreground bg-foreground text-background"
                    : "border-border hover:bg-muted",
                )}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        {product.colors.length ? (
          <div className="space-y-2">
            <Label>Couleur</Label>
            <div className="flex flex-wrap gap-2">
              {product.colors.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={cn(
                    "rounded-md border px-3 py-2 text-sm",
                    c === color
                      ? "border-foreground bg-foreground text-background"
                      : "border-border hover:bg-muted",
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor={`nick-${product.id}`}>
            Surnom au dos (optionnel, {product.nickname_max} car. max)
          </Label>
          <Input
            id={`nick-${product.id}`}
            value={nickname}
            maxLength={product.nickname_max}
            onChange={(e) => setNickname(e.target.value)}
          />
          {nickErr ? <p className="text-xs text-destructive">{nickErr}</p> : null}
        </div>
        {canOrder ? (
          <Button disabled={busy || !!nickErr || !size} onClick={submit}>
            {busy ? "…" : "Commander"}
          </Button>
        ) : signedIn ? (
          <p className="text-sm text-muted-foreground">
            Ton compte doit être validé par le BDE pour commander.
          </p>
        ) : (
          <Button asChild variant="outline">
            <Link to="/connexion">Se connecter pour commander</Link>
          </Button>
        )}
      </div>
    </section>
  );
}

function OrderTracker({
  order,
  product,
  onChange,
}: {
  order: HoodieOrderRow;
  product: HoodieProduct | undefined;
  onChange: () => void;
}) {
  const idx = ORDER_STEPS.findIndex((s) => s.status === order.status);
  async function cancel() {
    const { error } = await db
      .from("hoodie_orders")
      .update({ status: "cancelled" })
      .eq("id", order.id);
    if (error) return void toast.error("Annulation impossible.");
    onChange();
  }
  return (
    <article className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">
          {product?.name ?? "Sweat"} · {order.size}
          {order.color ? ` · ${order.color}` : ""}
          {order.nickname ? ` · « ${order.nickname} »` : ""}
        </p>
        <p className="text-xs text-muted-foreground">
          Commandé le {new Date(order.created_at).toLocaleDateString("fr-FR")}
        </p>
      </div>
      {order.status === "cancelled" ? (
        <p className="mt-3 text-sm text-muted-foreground">{ORDER_STATUS_LABEL.cancelled}</p>
      ) : (
        <ol className="mt-4 grid grid-cols-5 gap-2">
          {ORDER_STEPS.map((s, i) => (
            <li key={s.status} className="space-y-2">
              <div className={cn("h-1.5 rounded-full", i <= idx ? "bg-foreground" : "bg-muted")} />
              <p
                className={cn(
                  "flex items-center gap-1 text-[11px] leading-tight",
                  i <= idx ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {i < idx ? <Check className="size-3" /> : null}
                {s.label}
              </p>
            </li>
          ))}
        </ol>
      )}
      {order.status === "pending_payment" ? (
        <Button size="sm" variant="ghost" className="mt-3" onClick={cancel}>
          Annuler la commande
        </Button>
      ) : null}
    </article>
  );
}
