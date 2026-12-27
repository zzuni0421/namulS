function decodeHtml(value = "") {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x27;|&#39;/g, "'");
}

function cleanText(value = "") {
  return decodeHtml(value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).trim();
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim();
  const page = Math.max(0, Math.min(9, Number(url.searchParams.get("page") || 0)));
  const safe = url.searchParams.get("safe") !== "off";

  const fail = (error, code, status = 400) => Response.json(
    { error, code, results: [] },
    { status, headers: { "Cache-Control": "no-store" } }
  );

  if (!query) return fail("검색어를 입력해 주세요.", "EMPTY_QUERY");
  if (query.length > 160) return fail("검색어는 160자 이하로 입력해 주세요.", "QUERY_TOO_LONG");

  const cache = caches.default;
  const cacheKey = new Request(url.toString(), { method: "GET" });
  try {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  } catch {}

  const upstreamUrl = new URL("https://html.duckduckgo.com/html/");
  upstreamUrl.search = new URLSearchParams({
    q: query,
    s: String(page * 30),
    kl: "kr-kr",
    kp: safe ? "1" : "-2"
  });

  try {
    const upstream = await fetch(upstreamUrl, {
      headers: {
        "Accept": "text/html,application/xhtml+xml",
        "User-Agent": "Mozilla/5.0 (compatible; namulS/1.0)"
      },
      redirect: "follow"
    });

    if (!upstream.ok) return fail("웹 검색 제공자가 응답하지 않습니다. 잠시 후 다시 시도해 주세요.", "SEARCH_PROVIDER_ERROR", 502);
    const html = await upstream.text();
    if (!html || !html.includes("result")) return fail("웹 검색 결과를 읽지 못했습니다.", "INVALID_SEARCH_RESPONSE", 502);

    const results = [];
    const blocks = html.match(/<div[^>]*class=["'][^"']*\bresult\b[^"']*["'][^>]*>[\s\S]*?(?=<div[^>]*class=["'][^"']*\bresult\b[^"']*["']|<\/body>)/gi) || [];
    for (const block of blocks) {
      const linkMatch = block.match(/<a[^>]*class=["'][^"']*result__a[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
        || block.match(/<a[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*result__a[^"']*["'][^>]*>([\s\S]*?)<\/a>/i);
      if (!linkMatch) continue;
      let target = decodeHtml(linkMatch[1]);
      try {
        const parsed = new URL(target, "https://duckduckgo.com");
        const redirect = parsed.searchParams.get("uddg");
        if (redirect) target = redirect;
      } catch {}
      if (!/^https?:\/\//i.test(target)) continue;
      const title = cleanText(linkMatch[2]);
      const snippetMatch = block.match(/class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|td|div)>/i);
      const displayUrl = (() => { try { return new URL(target).hostname; } catch { return ""; } })();
      if (title && !results.some(item => item.url === target)) {
        results.push({ id: target, title, description: snippetMatch ? cleanText(snippetMatch[1]) : "", url: target, source: displayUrl });
      }
    }

    const payload = { results: results.slice(0, 20), page, hasMore: results.length >= 10 };
    const response = Response.json(payload, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=600" }
    });
    if (results.length) {
      try { await cache.put(cacheKey, response.clone()); } catch {}
    }
    return response;
  } catch {
    return fail("웹 검색에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", "SEARCH_FETCH_FAILED", 502);
  }
}