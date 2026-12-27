export async function onRequestGet({ request }) {
  const cache = caches.default;
  const cacheKey = new Request("https://namuls-internal-cache/trending-kr-v1");
  const refresh = new URL(request.url).searchParams.get("refresh") === "1";
  if (!refresh) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) return cached;
    } catch {}
  }

  try {
    const upstream = await fetch("https://trends.google.com/trending/rss?geo=KR", {
      headers: { Accept: "application/rss+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(12000)
    });
    if (!upstream.ok) throw new Error("Google Trends 응답 오류 (" + upstream.status + ")");
    const xml = await upstream.text();
    const items = xml.split("<item>").slice(1).map(part => part.split("</item>")[0]);
    const decode = value => value
      .replace(/<!\[CDATA\[/g, "").replace(/\]\]>/g, "")
      .replace(/&amp;/g, "&").replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
    const readTag = (block, tag) => {
      const start = block.indexOf("<" + tag);
      if (start < 0) return "";
      const openEnd = block.indexOf(">", start);
      const close = block.indexOf("</" + tag + ">", openEnd);
      return openEnd < 0 || close < 0 ? "" : decode(block.slice(openEnd + 1, close));
    };
    const trends = items.map(block => ({
      query: readTag(block, "title"),
      traffic: readTag(block, "ht:approx_traffic")
    })).filter(item => item.query).slice(0, 20);
    if (!trends.length) throw new Error("인기 검색어 데이터가 없습니다.");
    const response = Response.json(
      { trends, updatedAt: new Date().toISOString(), provider: "Google Trends" },
      { headers: { "Cache-Control": "public, max-age=0, s-maxage=900" } }
    );
    try { await cache.put(cacheKey, response.clone()); } catch {}
    return response;
  } catch (error) {
    return Response.json(
      { error: error.message || "인기 검색어를 불러오지 못했습니다.", trends: [] },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
