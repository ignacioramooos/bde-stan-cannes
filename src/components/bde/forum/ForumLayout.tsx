import { classLabel } from "@/lib/afterclass-flow";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { MessageSquare, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useForumPosts } from "@/hooks/use-bde-data";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import type { ForumPost } from "@/lib/bde-modules-mock";

function PostItem({
  post,
  isAdmin,
  onDelete,
}: {
  post: ForumPost & { realAuthor?: string };
  isAdmin: boolean;
  onDelete?: (id: string) => void;
}) {
  return (
    <article className="flex gap-4 py-5">
      <Avatar>
        <AvatarFallback
          className={post.anonymous ? "bg-muted text-foreground" : "bg-primary/10 text-primary"}
        >
          {post.anonymous ? "?" : post.author.slice(0, 1)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm text-foreground">
              {post.anonymous ? "Élève anonyme" : `${post.author} · ${classLabel(post.track)}`}
            </strong>
            {post.anonymous && isAdmin && post.realAuthor ? (
              <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                Modération BDE : {post.realAuthor} ({classLabel(post.track)})
              </span>
            ) : null}
            <span className="text-xs text-muted-foreground">{post.createdAt}</span>
          </div>
          {isAdmin && onDelete ? (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-destructive"
              title="Supprimer ce message"
              onClick={() => onDelete(post.id)}
            >
              <Trash2 className="size-3.5" />
            </Button>
          ) : null}
        </div>
        <p className="mt-2 text-sm leading-relaxed text-foreground/90 whitespace-pre-wrap">
          {post.content}
        </p>
        {post.comments > 0 && (
          <div className="mt-3 flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <MessageSquare className="size-3.5" /> {post.comments} commentaire
              {post.comments > 1 ? "s" : ""}
            </span>
          </div>
        )}
      </div>
    </article>
  );
}

function CreatePostDialog({ defaultAnonymous = false }: { defaultAnonymous?: boolean }) {
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState("");
  const [anonymous, setAnonymous] = useState(defaultAnonymous);
  const [loading, setLoading] = useState(false);
  const { session, access, profile } = useAuth();
  const qc = useQueryClient();

  if (access !== "approved") {
    return (
      <Button asChild className="rounded-xl">
        <Link to="/connexion" search={{ redirect: "/forum" }}>
          <Plus className="size-4" /> Se connecter pour publier
        </Link>
      </Button>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setLoading(true);
    try {
      if (supabase && session?.user.id) {
        const authorName = profile
          ? `${profile.first_name ?? ""} ${profile.last_name ?? ""}`.trim() || "Élève"
          : "Élève";
        const trackName = profile?.class_track ?? "Stan";

        const { error } = await supabase.from("forum_posts").insert({
          author: authorName,
          track: trackName,
          content: content.trim(),
          anonymous: anonymous,
          comments: 0,
        });
        if (error) throw error;
        toast.success(anonymous ? "Message anonyme publié." : "Message publié.");
        qc.invalidateQueries({ queryKey: ["forum_posts"] });
      } else {
        throw new Error("Reconnecte-toi pour réessayer.");
      }
      setContent("");
      setOpen(false);
    } catch {
      toast.error("Impossible de publier. Réessaie dans un instant.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="rounded-xl">
          <Plus className="size-4" /> Nouveau message
        </Button>
      </DialogTrigger>
      <DialogContent className="rounded-2xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Publier sur le forum</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="post-content">Ton message</Label>
            <Textarea
              id="post-content"
              required
              rows={4}
              placeholder="Partage une question, une remarque ou une annonce..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="rounded-xl"
            />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-border/80 bg-muted/30 p-3">
            <div className="space-y-0.5">
              <Label htmlFor="anon-toggle" className="text-sm font-medium">
                Mode anonyme
              </Label>
              <p className="text-xs text-muted-foreground">
                Ton nom sera masqué aux élèves, mais visible par les modérateurs du BDE.
              </p>
            </div>
            <Switch id="anon-toggle" checked={anonymous} onCheckedChange={setAnonymous} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={loading || !content.trim()}>
              {loading ? "Publication…" : "Publier"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AnonymousFeed({
  posts,
  isAdmin,
  onDelete,
}: {
  posts: (ForumPost & { realAuthor?: string })[];
  isAdmin: boolean;
  onDelete?: (id: string) => void;
}) {
  return (
    <div className="dark overflow-hidden rounded-2xl border border-border bg-background text-foreground shadow-2xs">
      <div className="sticky top-14 z-10 flex items-start gap-3 border-b border-border bg-muted/60 p-4 text-sm">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-500" />
        <span>
          Les autres élèves ne voient ni ton nom ni ta classe. Le BDE peut les consulter pour
          modérer les messages.
        </span>
      </div>
      <div className="divide-y divide-border px-5">
        {posts.length ? (
          posts.map((p) => (
            <PostItem key={p.id} post={p} isAdmin={isAdmin} {...(onDelete ? { onDelete } : {})} />
          ))
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Aucun message anonyme pour l'instant.
          </p>
        )}
      </div>
    </div>
  );
}

export function ForumLayout() {
  const { isAdmin } = useAuth();
  const { data = [], isLoading, isError, refetch } = useForumPosts(isAdmin);
  const qc = useQueryClient();
  const [tab, setTab] = useState("classique");
  if (isLoading) return <p>Chargement des messages…</p>;
  if (isError)
    return (
      <p>
        Messages indisponibles.{" "}
        <button className="underline" onClick={() => void refetch()}>
          Réessayer
        </button>
      </p>
    );
  const classicPosts = data.filter((p) => !p.anonymous);
  const anonymousPosts = data.filter((p) => p.anonymous);

  const handleDelete = async (id: string) => {
    if (!confirm("Supprimer ce message ?")) return;
    if (supabase) {
      const { error } = await supabase.from("forum_posts").delete().eq("id", id);
      if (error) {
        toast.error("Erreur de suppression : " + error.message);
        return;
      }
    }
    toast.success("Message supprimé.");
    qc.invalidateQueries({ queryKey: ["forum_posts"] });
  };

  return (
    <div className="space-y-6">
      <Tabs value={tab} onValueChange={setTab}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <TabsList>
            <TabsTrigger value="classique">Public ({classicPosts.length})</TabsTrigger>
            <TabsTrigger value="anonyme">Anonyme ({anonymousPosts.length})</TabsTrigger>
          </TabsList>
          <CreatePostDialog key={tab} defaultAnonymous={tab === "anonyme"} />
        </div>
        <TabsContent value="classique" className="mt-6">
          {classicPosts.length ? (
            <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border/80 bg-card px-5 shadow-2xs">
              {classicPosts.map((p) => (
                <PostItem key={p.id} post={p} isAdmin={isAdmin} onDelete={handleDelete} />
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-muted/60 px-6 py-10 text-muted-foreground">
              Aucun message dans le forum pour l'instant.
            </div>
          )}
        </TabsContent>
        <TabsContent value="anonyme" className="mt-6">
          <AnonymousFeed posts={anonymousPosts} isAdmin={isAdmin} onDelete={handleDelete} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
