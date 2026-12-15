import { createHash } from "node:crypto";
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
      else
        expect(
          createHash("sha256")
            .update(new Uint8Array(await response.arrayBuffer()))
            .digest("hex"),
        ).toBe("59f5409668d4d3ddd8288ff79a1188b95b661d4984018213bef27ebd68a6c534");
      expect(
        (await handlers[method]({ request: new Request(origin + "/api/qr?t=invalid", { method }) }))
          .status,
      ).toBe(400);
    }
  });
});
