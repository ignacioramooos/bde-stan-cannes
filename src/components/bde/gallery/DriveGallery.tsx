import { useState } from "react";
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { mockGallery, type GalleryImage } from "@/lib/bde-modules-mock";

function GalleryTile({ image, onOpen }: { image: GalleryImage; onOpen: () => void }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative mb-3 block w-full overflow-hidden rounded-xl border border-border/80 transition-all hover:border-border hover:shadow-md"
    >
      {!loaded ? <Skeleton className="absolute inset-0" /> : null}
      <img
        src={image.url}
        alt={image.description}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        className="w-full transition-transform duration-300 group-hover:scale-[1.03]"
      />
    </button>
  );
}

export function ImageLightbox({
  images,
  index,
  onIndexChange,
  onClose,
}: {
  images: GalleryImage[];
  index: number | null;
  onIndexChange: (i: number) => void;
  onClose: () => void;
}) {
  const image = index === null ? null : images[index];
  return (
    <Dialog open={!!image} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl rounded-2xl border-none bg-primary p-2 text-primary-foreground [&>button]:hidden">
        <DialogTitle className="sr-only">{image?.description ?? "Photo"}</DialogTitle>
        {image ? (
          <img
            src={image.url}
            alt={image.description}
            className="max-h-[80vh] w-full rounded-xl object-contain"
          />
        ) : null}
        <div className="flex items-center justify-between gap-2 p-2">
          <p className="text-sm">{image?.description}</p>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Précédente"
              onClick={() => onIndexChange(((index ?? 0) - 1 + images.length) % images.length)}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Suivante"
              onClick={() => onIndexChange(((index ?? 0) + 1) % images.length)}
            >
              <ChevronRight />
            </Button>
            <Button asChild variant="ghost" size="icon" aria-label="Télécharger">
              <a href={image?.url} download>
                <Download />
              </a>
            </Button>
            <Button variant="ghost" size="icon" aria-label="Fermer" onClick={onClose}>
              <X />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const DRIVE_FOLDER_ID = "10-7dpCDh654uSQ0kuv076SwfK-5xNN_m";
const DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${DRIVE_FOLDER_ID}`;

export function DriveGallery({ images = [] }: { images?: GalleryImage[] }) {
  const [index, setIndex] = useState<number | null>(null);

  if (!images.length) {
    return (
      <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-2xs">
        <div className="flex items-center justify-between border-b border-border/80 bg-muted/40 px-5 py-3 text-sm">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-500" />
            <span className="text-sm text-muted-foreground">
              Dossier Google Drive officiel du BDE
            </span>
          </div>
          <a
            className="text-xs font-semibold underline underline-offset-4 hover:text-foreground"
            href={DRIVE_FOLDER_URL}
            target="_blank"
            rel="noreferrer"
          >
            Ouvrir dans Drive ↗
          </a>
        </div>
        <iframe
          title="Photos et archives du BDE"
          src={`https://drive.google.com/embeddedfolderview?id=${DRIVE_FOLDER_ID}#grid`}
          className="h-[60vh] w-full bg-background"
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {images.map((img, i) => (
          <GalleryTile key={img.id} image={img} onOpen={() => setIndex(i)} />
        ))}
      </div>
      <ImageLightbox
        images={images}
        index={index}
        onIndexChange={setIndex}
        onClose={() => setIndex(null)}
      />
    </div>
  );
}
