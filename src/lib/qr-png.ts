import QRCode from "qrcode";

export const BDE3_TOKEN_RE =
  /^BDE3\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{32}$/i;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(typeBytes: Uint8Array, data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < typeBytes.length; i++) {
    c = CRC_TABLE[(c ^ typeBytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new Uint8Array(4);
  for (let i = 0; i < 4; i++) typeBytes[i] = type.charCodeAt(i);
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false);
  out.set(typeBytes, 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(typeBytes, data), false);
  return out;
}

function adler32(data: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  let i = 0;
  while (i < data.length) {
    const end = Math.min(i + 5552, data.length);
    for (; i < end; i++) {
      a += data[i]!;
      b += a;
    }
    a %= MOD;
    b %= MOD;
  }
  return ((b << 16) | a) >>> 0;
}

/** Pure-JS RFC 1950 zlib stream using stored DEFLATE blocks (fallback if CompressionStream is unavailable). */
function zlibStoredFallback(raw: Uint8Array): Uint8Array {
  const BLOCK = 65535;
  const numBlocks = Math.max(1, Math.ceil(raw.length / BLOCK));
  const out = new Uint8Array(2 + raw.length + numBlocks * 5 + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let pos = 2;
  for (let b = 0; b < numBlocks; b++) {
    const start = b * BLOCK;
    const end = Math.min(start + BLOCK, raw.length);
    const len = end - start;
    const isLast = b === numBlocks - 1 ? 1 : 0;
    out[pos++] = isLast;
    out[pos++] = len & 0xff;
    out[pos++] = (len >>> 8) & 0xff;
    const nlen = ~len & 0xffff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >>> 8) & 0xff;
    out.set(raw.subarray(start, end), pos);
    pos += len;
  }
  const dv = new DataView(out.buffer);
  dv.setUint32(pos, adler32(raw), false);
  return out;
}

async function zlibCompress(raw: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== "undefined") {
    try {
      const cs = new CompressionStream("deflate");
      const writer = cs.writable.getWriter();
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      void writer.write(copy);
      void writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return new Uint8Array(buf);
    } catch {
      // Fall back to pure-JS stored zlib blocks
    }
  }
  return zlibStoredFallback(raw);
}

/**
 * Worker-safe pure-TS 24-bit RGB PNG QR generator.
 * Zero Node stream/pngjs/canvas dependencies; compatible with Cloudflare Workers, Bun, Node, and email image proxies.
 */
export async function renderQrPngBytes(
  text: string,
  opts: {
    scale?: number;
    marginModules?: number;
    errorCorrectionLevel?: "L" | "M" | "Q" | "H";
    darkRgb?: readonly [number, number, number];
    lightRgb?: readonly [number, number, number];
  } = {},
): Promise<Uint8Array> {
  const scale = Math.max(4, Math.min(20, opts.scale ?? 10));
  const margin = Math.max(2, Math.min(8, opts.marginModules ?? 3));
  const dark = opts.darkRgb ?? ([15, 23, 42] as const); // #0f172a deep slate-navy (high contrast >17:1 on white)
  const light = opts.lightRgb ?? ([255, 255, 255] as const);

  const qr = QRCode.create(text, {
    errorCorrectionLevel: opts.errorCorrectionLevel ?? "H",
  });
  const count = qr.modules.size;
  const data = qr.modules.data;
  const totalModules = count + margin * 2;
  const dim = totalModules * scale;
  const rowBytes = 1 + dim * 3;
  const raw = new Uint8Array(dim * rowBytes);

  // Pre-build one scanline per module row and copy `scale` times for speed
  const moduleRowBuf = new Uint8Array(rowBytes);
  for (let my = 0; my < totalModules; my++) {
    moduleRowBuf[0] = 0; // PNG filter type 0 (None)
    const qrY = my - margin;
    const inY = qrY >= 0 && qrY < count;
    let p = 1;
    for (let mx = 0; mx < totalModules; mx++) {
      const qrX = mx - margin;
      const isDark = inY && qrX >= 0 && qrX < count && Boolean(data[qrY * count + qrX]);
      const c = isDark ? dark : light;
      for (let s = 0; s < scale; s++) {
        moduleRowBuf[p++] = c[0];
        moduleRowBuf[p++] = c[1];
        moduleRowBuf[p++] = c[2];
      }
    }
    const baseRow = my * scale;
    for (let sy = 0; sy < scale; sy++) {
      raw.set(moduleRowBuf, (baseRow + sy) * rowBytes);
    }
  }

  const compressed = await zlibCompress(raw);

  const ihdr = new Uint8Array(13);
  const ihdrDv = new DataView(ihdr.buffer);
  ihdrDv.setUint32(0, dim, false);
  ihdrDv.setUint32(4, dim, false);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 2; // Truecolor RGB (universal across Gmail & Brevo img-cache JPEG transcoders)
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const cIhdr = makeChunk("IHDR", ihdr);
  const cIdat = makeChunk("IDAT", compressed);
  const cIend = makeChunk("IEND", new Uint8Array(0));

  const png = new Uint8Array(sig.length + cIhdr.length + cIdat.length + cIend.length);
  let offset = 0;
  png.set(sig, offset);
  offset += sig.length;
  png.set(cIhdr, offset);
  offset += cIhdr.length;
  png.set(cIdat, offset);
  offset += cIdat.length;
  png.set(cIend, offset);
  return png;
}

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Runtime-agnostic Uint8Array -> base64 encoder (no Node Buffer required). */
export function uint8ToBase64(bytes: Uint8Array): string {
  let out = "";
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i]!;
    const b1 = i + 1 < len ? bytes[i + 1]! : 0;
    const b2 = i + 2 < len ? bytes[i + 2]! : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(triple >>> 18) & 0x3f];
    out += B64_CHARS[(triple >>> 12) & 0x3f];
    out += i + 1 < len ? B64_CHARS[(triple >>> 6) & 0x3f] : "=";
    out += i + 2 < len ? B64_CHARS[triple & 0x3f] : "=";
  }
  return out;
}
