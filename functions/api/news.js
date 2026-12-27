function decodeXml(value = "") {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .trim();
}

function readTag(xml, tag) {
  const match = xml.match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i"));
  return match ? decodeXml(match[1]) : "";
}

function toCompactDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + month + day;
}

export async function onRequestGet({ request }) {
  const requestUrl = new URL(request.url);
  const query = (requestUrl.searchParams.get("q") || "").trim();

  const jsonError = (error, status = 400, code = "BAD_REQUEST") =>
    Response.json({ error, code }, {
      status,
      headers: { "Cache-Control": "no-store" }
    });

  if (!query) return jsonError("검색어를 입력해 주세요.", 400, "EMPTY_QUERY");
  if (query.length > 160) return jsonError("검색어는 160자 이하로 입력해 주세요.", 400, "QUERY_TOO_LONG");

  const cache = caches.default;
  const cacheKey = new Request(requestUrl.toString(), { method: "GET" });

  try {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const body = await cached.clone().json();
      if (body && Array.isArray(body.articles)) {
        return Response.json(body, { headers: { "Cache-Control": "public, max-age=60" } });
      }
    }
  } catch {
    // Continue with a fresh RSS request if cache is unavailable.
  }

  const rssUrl = new URL("https://news.google.com/rss/search");
  rssUrl.search = new URLSearchParams({
    q: query,
    hl: "ko",
    gl: "KR",
    ceid: "KR:ko"
  });

  try {
    const upstream = await fetch(rssUrl.toString(), {
      headers: {
        "Accept": "application/rss+xml, application/xml, text/xml",
        "User-Agent": "Mozilla/5.0 (compatible; namulS/1.0)"
      },
      redirect: "follow"
    });

    if (!upstream.ok) {
      return jsonError("Google 뉴스 서버가 응답하지 않습니다. 잠시 후 다시 시도해 주세요.", 502, "GOOGLE_NEWS_ERROR");
    }

    const xml = await upstream.text();
    if (!xml || !/<rss[\\s>]/i.test(xml)) {
      return jsonError("Google 뉴스에서 올바른 RSS 데이터를 받지 못했습니다.", 502, "INVALID_RSS");
    }

    const articles = [...xml.matchAll(/<item(?:\\s[^>]*)?>([\\s\\S]*?)<\\/item>/gi)]
      .map(([_, item], index) => {
        const title = readTag(item, "title");
        const url = readTag(item, "link");
        const source = readTag(item, "source") || "Google 뉴스";
        const published = readTag(item, "pubDate");
        return {
          id: url || String(index),
          title,
          url,
          domain: source,
          seendate: toCompactDate(published),
          socialimage: ""
        };
      })
      .filter(item => item.title && item.url)
      .slice(0, 18);

    const payload = { articles };
    const response = Response.json(payload, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=900" }
    });

    if (articles.length) {
      try {
        await cache.put(cacheKey, response.clone());
      } catch {
        // Search results remain available without edge caching.
      }
    }

    return response;
  } catch {
    return jsonError("Google 뉴스 검색에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", 502, "RSS_FETCH_FAILED");
  }
}
