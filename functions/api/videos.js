function decodeXml(value = "") {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .trim();
}

function tag(xml, name) {
  const match = xml.match(new RegExp("<" + name.replace(":", "\\:") + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name.replace(":", "\\:") + ">", "i"));
  return match ? decodeXml(match[1]) : "";
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim();
  const fail = (error, code, status = 400) => Response.json({ error, code, videos: [] }, { status, headers: { "Cache-Control": "no-store" } });
  if (!query) return fail("검색어를 입력해 주세요.", "EMPTY_QUERY");
  if (query.length > 120) return fail("검색어가 너무 깁니다.", "QUERY_TOO_LONG");

  const cache = caches.default;
  const key = new Request(url.toString(), { method: "GET" });
  try {
    const cached = await cache.match(key);
    if (cached) return cached;
  } catch {}

  try {
    const feedUrl = new URL("https://www.youtube.com/feeds/videos.xml");
    feedUrl.searchParams.set("search_query", query);
    const response = await fetch(feedUrl, {
      headers: { "Accept": "application/atom+xml, application/xml, text/xml", "User-Agent": "Mozilla/5.0 (compatible; namulS/1.0)" },
      redirect: "follow"
    });
    if (!response.ok) return fail("동영상 검색 제공자가 응답하지 않습니다.", "VIDEO_PROVIDER_ERROR", 502);
    const xml = await response.text();
    if (!xml.includes("<feed")) return fail("동영상 검색 결과를 읽지 못했습니다.", "INVALID_VIDEO_FEED", 502);

    const videos = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)].map(([_, entry]) => {
      const id = tag(entry, "yt:videoId");
      const title = tag(entry, "title");
      const author = tag(entry, "name");
      const published = tag(entry, "published");
      if (!id || !title) return null;
      return {
        id,
        title,
        description: [author, published ? new Date(published).toLocaleDateString("ko-KR") : ""].filter(Boolean).join(" · "),
        url: "https://www.youtube.com/watch?v=" + id,
        image: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg",
        source: author || "YouTube"
      };
    }).filter(Boolean).slice(0, 15);

    const result = Response.json({ videos }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=900" } });
    if (videos.length) {
      try { await cache.put(key, result.clone()); } catch {}
    }
    return result;
  } catch {
    return fail("동영상 검색에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", "VIDEO_FETCH_FAILED", 502);
  }
}