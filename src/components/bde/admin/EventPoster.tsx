import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { eventPath, eventTime, fromEvent, cannesDate, type AgendaItem } from "@/lib/programme";
import { publicTier, type EventRow, type TierRow } from "@/lib/ticketing";

const formats = {
  story: { width: 1080, height: 1920, label: "Story / Réseaux" },
  a4: { width: 1240, height: 1754, label: "Affiche A4 Impression" },
} as const;
type Format = keyof typeof formats;

async function drawPoster(item: AgendaItem, url: string, format: Format, prices: string) {
  const logo = new Image();
  logo.src = "/bde-stan-logo-inverse.png";
  const qr = document.createElement("canvas");
  await Promise.all([
    logo.decode(),
    document.fonts.load('700 96px "Instrument Sans"'),
    QRCode.toCanvas(qr, url, { margin: 4, scale: 11, errorCorrectionLevel: "M" }),
  ]);
  const canvas = document.createElement("canvas");
  const { width, height } = formats[format];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const navy = "#0f172a",
    paper = "#f8fafc",
    accent = "#194ca3",
    pad = 72,
    inner = width - 2 * pad;
  const header = Math.round(height * 0.36);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = navy;
  ctx.fillRect(0, 0, width, header);
  ctx.drawImage(logo, pad, 52, 146, (146 * logo.height) / logo.width);
  ctx.textBaseline = "middle";
  ctx.fillStyle = paper;
  const font = (size: number) => {
    ctx.font = "700 " + size + 'px "Instrument Sans", sans-serif';
  };
  font(36);
  ctx.fillText("Institut Stanislas Cannes", pad + 184, 108);
  font(27);
  ctx.fillText("Enseignement supérieur", pad + 184, 154);
  ctx.fillRect(pad, 233, inner, 2);

  function block(text: string, center: number, maxHeight: number, initial: number, badges = false) {
    const available = inner - (badges ? 56 : 0);
    for (let size = initial; size >= 22; size -= 2) {
      font(size);
      const lines: string[] = [];
      let line = "";
      for (const word of text.trim().split(/ +/)) {
        if (line && ctx.measureText(line + " " + word).width > available) {
          lines.push(line);
          line = "";
        }
        if (line) line += " ";
        for (const glyph of word) {
          if (ctx.measureText(line + glyph).width > available) {
            lines.push(line);
            line = "";
          }
          line += glyph;
        }
      }
      if (line) lines.push(line);
      const step = size * (badges ? 1.85 : 1.16);
      if (step * lines.length > maxHeight) continue;
      lines.forEach((part, i) => {
        const y = center + step * (i - (lines.length - 1) / 2);
        if (badges) {
          ctx.fillStyle = "#dbeafe";
          ctx.beginPath();
          ctx.roundRect(pad, y - size * 0.79, ctx.measureText(part).width + 56, size * 1.58, size);
          ctx.fill();
          ctx.fillStyle = accent;
        }
        ctx.fillText(part, pad + (badges ? 28 : 0), y);
      });
      return;
    }
    throw new Error("Texte trop long pour cette affiche.");
  }
  block(item.title, (header + 233) / 2, header - 290, 112);
  ctx.fillStyle = accent;
  const date = cannesDate(item.start, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  block(date[0]!.toUpperCase() + date.slice(1), header + 87, 94, 60);
  ctx.fillStyle = navy;
  block(eventTime(item), header + 175, 80, 50);
  if (item.location) block(item.location, header + 266, 98, 42);
  if (prices) block(prices, header + 400, 148, 38, true);
  const bottom = header + 506;
  ctx.fillStyle = "#cbd5e1";
  ctx.fillRect(pad, bottom, inner, 2);
  const qrSize = Math.min(qr.width, height - bottom - 78, inner * 0.55);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    qr,
    width - pad - qrSize,
    Math.floor((bottom + height - qrSize) / 2),
    qrSize,
    qrSize,
  );
  ctx.fillStyle = navy;
  const middle = (bottom + height) / 2;
  font(58);
  ctx.fillText("Réserve", pad, middle - 68);
  ctx.fillText("ta place", pad, middle + 2);
  font(30);
  ctx.fillStyle = accent;
  ctx.fillText(new URL(url).hostname, pad, middle + 86);
  return canvas.toDataURL("image/png");
}

export function EventPoster({ event, tiers = [] }: { event: EventRow; tiers?: TierRow[] }) {
  const [format, setFormat] = useState<Format>("story");
  const prices = tiers
    .filter((t) => t.event_id === event.id && publicTier(t))
    .map((t) => {
      const price = (t.price_cents / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
      return t.name + "\u00a0:\u00a0" + price + "\u00a0€";
    })
    .join(" · ");
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState("");
  const [error, setError] = useState(false);
  const item = fromEvent(event);
  const url = new URL(eventPath(item), "https://bdestancannes.com").href;
  const { title, start, location, end } = item;
  useEffect(() => {
    if (!open) return;
    setError(false);
    setImage("");
    let live = true;
    void drawPoster({ id: event.id, title, start, location, end }, url, format, prices)
      .then((png) => {
        if (live) setImage(png);
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [open, format, prices, url, event.id, title, start, location, end]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <QrCode />
          Affiche et lien
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md max-h-[94dvh] overflow-y-auto">
        <DialogTitle>Partager la billetterie</DialogTitle>
        <DialogDescription>
          Le QR ouvre la page publique de réservation. Il ne donne aucun accès à l’entrée.
        </DialogDescription>
        <div className="grid grid-cols-2 rounded-xl bg-muted p-1 gap-1">
          {(Object.keys(formats) as Format[]).map((key) => (
            <button
              key={key}
              className="press rounded-lg px-2 py-2 text-sm font-medium aria-pressed:bg-card aria-pressed:shadow-sm"
              aria-pressed={format === key}
              onClick={() => {
                if (key !== format) {
                  setImage("");
                  setFormat(key);
                }
              }}
            >
              {formats[key].label}
              <span className="block font-mono-meta text-xs">
                {formats[key].width} × {formats[key].height}
              </span>
            </button>
          ))}
        </div>
        {image ? (
          <img
            src={image}
            className="mx-auto max-h-[46dvh] rounded-lg"
            alt={"Affiche de " + event.title}
          />
        ) : (
          <p role="status">
            {error ? "Affiche indisponible. Le lien reste accessible." : "Création de l’affiche…"}
          </p>
        )}
        <input
          readOnly
          value={url}
          onFocus={(e) => e.target.select()}
          className="w-full rounded-lg border p-3 text-sm"
          aria-label="Lien public"
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                toast.success("Lien copié.");
              } catch {
                toast.error("Sélectionne le lien pour le copier.");
              }
            }}
          >
            <Copy />
            Copier le lien
          </Button>
          {image && (
            <Button asChild>
              <a href={image} download={"affiche-stan-" + event.id + "-" + format + ".png"}>
                <Download />
                Affiche PNG
              </a>
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
