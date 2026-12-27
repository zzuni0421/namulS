
function decodeXml(value = "") {
  return value.replace(/<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).trim();
}
function readTag(xml, tag) {
  const match = xml.match(new RegExp("<" + tag + "(?:\\\\s[^>]*)?>([\\\\s\\\\S]*?)</" + tag + ">", "i"));
  return match ? decodeXml(match[1]).replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim() : "";
}
function extractItems(xml) {
  return [...xml.matchAll(/<item(?:\\s[^>]*)?>([\\s\\S]*?)<\\/item>/gi)].map(match => match[1]);
}
function getArticleUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (parsed.hostname.includes("bing.com") && parsed.pathname.includes("apiclick")) return parsed.searchParams.get("url") || raw;
  } catch {}
  return raw;
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim();
  const page = Math.max(0, Math.min(9, Number(url.searchParams.get("page") || 0)));
  const safe = url.searchParams.get("safe") !== "off";
  const fail = (error, code, status = 400) => Response.json({ error, code, results: [] }, { status, headers: { "Cache-Control": "no-store" } });
  if (!query) return fail("검색어를 입력해 주세요.", "EMPTY_QUERY");
  if (query.length > 160) return fail("검색어는 160자 이하로 입력해 주세요.", "QUERY_TOO_LONG");

  const cache = caches.default;
  const cacheKey = new Request(url.toString(), { method: "GET" });
  try { const cached = await cache.match(cacheKey); if (cached) return cached; } catch {}

  try {
    const endpoint = new URL("https://www.bing.com/search");
    endpoint.search = new URLSearchParams({ q: query, format: "rss", mkt: "ko-KR", setlang: "ko", first: String(page * 10 + 1), safeSearch: safe ? "Moderate" : "Off" });
    const upstream = await fetch(endpoint, {
      headers: { "Accept": "application/rss+xml, application/xml, text/xml", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36" },
      redirect: "follow", signal: AbortSignal.timeout(10000)
    });
    if (!upstream.ok) return fail("Bing 웹 검색 서버가 응답하지 않습니다.", "BING_SEARCH_ERROR", 502);
    const xml = await upstream.text();
    if (!/<(?:rss|feed)[\\s>]/i.test(xml) || !/<item[\\s>]/i.test(xml)) return fail("Bing 웹 검색에서 올바른 RSS 결과를 받지 못했습니다.", "INVALID_BING_SEARCH_RSS", 502);
    const results = extractItems(xml).map((item, index) => {
      const target = getArticleUrl(readTag(item, "link"));
      const title = readTag(item, "title");
      let source = "Bing";
      try { source = new URL(target).hostname; } catch {}
      return { id: target || String(index), title, description: readTag(item, "description"), url: target, source };
    }).filter(item => item.title && /^https?:\\/\\//i.test(item.url));
    const response = Response.json({ results: results.slice(0, 20), page, hasMore: results.length >= 10 }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=600" } });
    if (results.length) { try { await cache.put(cacheKey, response.clone()); } catch {} }
    return response;
  } catch {
    return fail("Bing 웹 검색에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", "BING_SEARCH_FETCH_FAILED", 502);
  }
}
