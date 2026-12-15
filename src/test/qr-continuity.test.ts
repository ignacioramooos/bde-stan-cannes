import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import { it, expect, describe } from "vitest";
import { extractQrToken, parseScannedTicketId } from "@/lib/qr-crypto";
import { Route } from "@/routes/api/qr";

const id = "cf7be6ee-4ae3-479c-b682-810baf66794c";
const signature = "0123456789abcdef0123456789abcdef";
const token = `BDE3.${id}.${signature}`;
const origin = "https://bdestancannes.com";
describe("Continuité des billets", () => {
  it.each([token, `BDE2.${id}.59876543.${signature}`, `BDE1.${id}.59876543.${signature}`])(
    "lit %s et ses liens",
    (t) => {
      for (const raw of [
        ` ${t} `,
        origin + "/billet/" + t,
        origin + "/api/qr?t=" + t + "&v=2",
        "/api/qr?t=" + t.replaceAll(".", "%2E"),
        encodeURIComponent(origin + "/billet/" + t),
        encodeURIComponent("/api/qr?t=" + t + "&v=2"),
      ]) {
        expect(extractQrToken(raw)).toBe(t);
        expect(parseScannedTicketId(raw)).toBe(id);
      }
    },
  );
  it.each(["%ZZ", "/bal-masque", "/invalid?t=" + token])("ignore %s", (raw) =>
    expect(parseScannedTicketId(raw)).toBeNull(),
  );
  it("préserve les octets du PNG de référence et le cache GET/HEAD", async () => {
    const handlers = Route.options.server?.handlers as Record<
      "GET" | "HEAD",
      (ctx: { request: Request }) => Promise<Response>
    >;
    for (const method of ["GET", "HEAD"] as const) {
      const response = await handlers[method]({
        request: new Request(origin + "/api/qr?t=" + token, { method }),
      });
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/png");
      expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      if (method === "HEAD") expect(response.body).toBeNull();
      else {
        const png = new Uint8Array(await response.arrayBuffer());
        expect(Array.from(png.slice(0, 8))).toEqual([
          0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        ]);
        const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
        const ihdrLen = dv.getUint32(8, false);
        expect(ihdrLen).toBe(13);
        expect(dv.getUint32(16, false)).toBe(495);
        expect(dv.getUint32(20, false)).toBe(495);
        expect([png[24], png[25]]).toEqual([8, 2]);
        const idatOffset = 8 + 12 + ihdrLen;
        const idatLen = dv.getUint32(idatOffset, false);
        const rawPixels = inflateSync(png.subarray(idatOffset + 8, idatOffset + 8 + idatLen));
        expect(createHash("sha256").update(rawPixels).digest("hex")).toBe(
          "2df187b50d3dd45d93dd7d113f03c87f00c7d3f61e7d044a0a85606eb6ba429c",
        );
      }
      expect(
        (await handlers[method]({ request: new Request(origin + "/api/qr?t=invalid", { method }) }))
          .status,
      ).toBe(400);
    }
  });
});
