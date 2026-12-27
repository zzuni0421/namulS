function decodeXml(value = "") {
  return value.replace(/<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).trim();
}

function readTag(xml, tag) {
  const match = xml.match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i"));
  return match ? decodeXml(match[1]).replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim() : "";
}

function extractItems(xml) {
  return [...xml.matchAll(/<item(?:\\s[^>]*)?>([\\s\\S]*?)<\\/item>/gi)].map(match => match[1]);
}

function getArticleUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (parsed.hostname.includes("bing.com") && parsed.pathname.includes("apiclick")) {
      return parsed.searchParams.get("url") || raw;
    }
  } catch {}
  return raw;
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim();
  const page = Math.max(0, Math.min(9, Number(url.searchParams.get("page") || 0)));
  const safe = url.searchParams.get("safe") !== "off";
  const fail = (error, code, status = 400, extra = {}) =>
    Response.json({ error, code, results: [], ...extra }, {
      status,
      headers: { "Cache-Control": "no-store" }
    });

  if (!query) return fail("검색어를 입력해 주세요.", "EMPTY_QUERY");
  if (query.length > 160) return fail("검색어는 160자 이하로 입력해 주세요.", "QUERY_TOO_LONG");

  const cache = caches.default;
  const cacheKey = new Request(url.toString(), { method: "GET" });
  try {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  } catch {}

  try {
    // Bing 일반 검색 RSS는 q + format=rss 형태로 단순하게 요청한다.
    const endpoint = new URL("https://www.bing.com/search");
    endpoint.search = new URLSearchParams({
      q: query,
      format: "rss",
      mkt: "en-US",
      setlang: "en-US"
    });

    const upstream = await fetch(endpoint, {
      headers: {
        "Accept": "application/rss+xml, application/xml, text/xml, */*",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(12000)
    });

    const contentType = upstream.headers.get("content-type") || "";
    const finalUrl = upstream.url || endpoint.toString();
    const body = await upstream.text();

    if (!upstream.ok) {
      return fail("Bing 웹 검색 서버가 응답하지 않습니다.", "BING_SEARCH_ERROR", 502, {
        upstreamStatus: upstream.status,
        upstreamContentType: contentType
      });
    }

    const items = extractItems(body);
    if (!items.length) {
      const preview = body.replace(/<script[\\s\\S]*?<\\/script>/gi, " ")
        .replace(/<style[\\s\\S]*?<\\/style>/gi, " ")
        .replace(/<[^>]*>/g, " ")
        .replace(/\\s+/g, " ")
        .trim()
        .slice(0, 180);

      return fail("Bing 웹 검색이 RSS 대신 다른 형식으로 응답했습니다.", "INVALID_BING_SEARCH_RSS", 502, {
        upstreamStatus: upstream.status,
        upstreamContentType: contentType,
        upstreamHost: (() => { try { return new URL(finalUrl).hostname; } catch { return ""; } })(),
        responsePreview: preview
      });
    }

    const results = items.map((item, index) => {
      const target = getArticleUrl(readTag(item, "link"));
      const title = readTag(item, "title");
      let source = "Bing";
      try { source = new URL(target).hostname; } catch {}
      return {
        id: target || String(index),
        title,
        description: readTag(item, "description"),
        url: target,
        source
      };
    }).filter(item => item.title && /^https?:\\/\\//i.test(item.url));

    const response = Response.json({
      results: results.slice(0, 20),
      page,
      hasMore: results.length >= 10,
      safeSearch: safe
    }, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=600" }
    });

    if (results.length) {
      try { await cache.put(cacheKey, response.clone()); } catch {}
    }
    return response;
  } catch (error) {
    return fail("Bing 웹 검색에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", "BING_SEARCH_FETCH_FAILED", 502, {
      detail: error?.name || "FetchError"
    });
  }
}
