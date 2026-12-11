// Достаёт название, цену и картинку товара по ссылке на магазин.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const J = (o: any) => new Response(JSON.stringify(o), { headers: { ...CORS, "Content-Type": "application/json" } });
const dec = (t: string) => t.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").trim();

function meta(html: string, name: string): string {
  for (const t of html.match(/<meta\b[^>]*>/gi) || []) {
    const k = (t.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (k && k.toLowerCase() === name) {
      const c = (t.match(/\bcontent\s*=\s*["']([^"']*)["']/i) || [])[1];
      if (c) return dec(c);
    }
  }
  return "";
}

function fromLd(html: string): any {
  const out: any = {};
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (o: any): void => {
        if (!o || typeof o !== "object") return;
        if (Array.isArray(o)) { o.forEach(walk); return; }
        const t = [].concat(o["@type"] || []).join();
        if (/Product/i.test(t)) {
          out.title ||= o.name;
          const img = Array.isArray(o.image) ? o.image[0] : (o.image?.url || o.image);
          out.image ||= typeof img === "string" ? img : "";
          const of = Array.isArray(o.offers) ? o.offers[0] : o.offers;
          const p = of?.price ?? of?.lowPrice ?? of?.offers?.[0]?.price;
          if (p != null && out.price == null) out.price = p;
        }
        if (o["@graph"]) walk(o["@graph"]);
      };
      walk(JSON.parse(m[1].trim()));
    } catch (_) { /* битый JSON-LD — пропускаем */ }
  }
  return out;
}

async function wildberries(id: string): Promise<any> {
  const r = await fetch(`https://card.wb.ru/cards/v2/detail?appType=1&curr=rub&dest=-1257786&nm=${id}`);
  const j: any = await r.json();
  const p = j?.data?.products?.[0];
  if (!p) return null;
  const price = (p.sizes?.find((s: any) => s.price)?.price?.product ?? 0) / 100;
  return { title: [p.brand, p.name].filter(Boolean).join(" "), price: price || null, image: "" };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { url } = await req.json();
    const u = new URL(String(url));
    if (!/^https?:$/.test(u.protocol)) return J({ error: "bad url" });
    if (/(^|\.)(localhost|internal|local)$/.test(u.hostname) || /^[\d.:]+$/.test(u.hostname)) return J({ error: "bad host" });

    const wb = u.hostname.includes("wildberries") && u.pathname.match(/catalog\/(\d+)/);
    if (wb) { try { const r = await wildberries(wb[1]); if (r) return J(r); } catch (_) { /* дальше общий способ */ } }

    const r = await fetch(u, {
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
        "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8",
        "Accept": "text/html,application/xhtml+xml",
      },
    });
    const html = (await r.text()).slice(0, 2_000_000);
    const ld = fromLd(html);
    const title = ld.title || meta(html, "og:title") || meta(html, "twitter:title") ||
      dec((html.match(/<title[^>]*>([^<]*)/i) || [])[1] || "");
    let image = ld.image || meta(html, "og:image") || meta(html, "twitter:image");
    const rawPrice = ld.price ?? (meta(html, "product:price:amount") || meta(html, "og:price:amount") || meta(html, "price"));
    if (image && image.startsWith("//")) image = "https:" + image;
    else if (image && image.startsWith("/")) image = new URL(image, u).href;
    const n = rawPrice != null && rawPrice !== "" ? Number(String(rawPrice).replace(/[^\d.,]/g, "").replace(",", ".")) : NaN;
    return J({ title: String(title || "").slice(0, 200), price: Number.isFinite(n) && n > 0 ? n : null, image: image || "" });
  } catch (e) {
    return J({ error: String((e as any)?.message || e) });
  }
});
