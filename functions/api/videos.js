function decodeHtml(value = "") {
  return value
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'");
}

function cleanText(value = "") {
  return decodeHtml(value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).trim();
}

function videoId(value = "") {
  try {
    const url = new URL(value, "https://www.youtube.com");
    if (url.hostname.endsWith("youtu.be")) return url.pathname.slice(1).split("/")[0];
    if (url.hostname.includes("youtube.com")) {
      if (url.pathname === "/watch") return url.searchParams.get("v") || "";
      const parts = url.pathname.split("/").filter(Boolean);
      if (["shorts", "embed", "live"].includes(parts[0])) return parts[1] || "";
    }
  } catch {}
  return "";
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim();
  const fail = (error, code, status = 400) => Response.json(
    { error, code, videos: [] },
    { status, headers: { "Cache-Control": "no-store" } }
  );

  if (!query) return fail("검색어를 입력해 주세요.", "EMPTY_QUERY");
  if (query.length > 120) return fail("검색어가 너무 깁니다.", "QUERY_TOO_LONG");

  const cache = caches.default;
  const key = new Request(url.toString(), { method: "GET" });
  try {
    const cached = await cache.match(key);
    if (cached) return cached;
  } catch {}

  try {
    const searchUrl = new URL("https://html.duckduckgo.com/html/");
    searchUrl.search = new URLSearchParams({
      q: "site:youtube.com/watch " + query,
      kl: "kr-kr"
    });

    const response = await fetch(searchUrl, {
      headers: {
        "Accept": "text/html,application/xhtml+xml",
        "User-Agent": "Mozilla/5.0 (compatible; namulS/1.0)"
      },
      redirect: "follow"
    });

    if (!response.ok) return fail("동영상 검색 제공자가 응답하지 않습니다.", "VIDEO_PROVIDER_ERROR", 502);
    const html = await response.text();
    if (!html || !html.includes("result")) return fail("동영상 검색 결과를 읽지 못했습니다.", "INVALID_VIDEO_RESPONSE", 502);

    const blocks = html.match(/<div[^>]*class=["'][^"']*\bresult\b[^"']*["'][^>]*>[\s\S]*?(?=<div[^>]*class=["'][^"']*\bresult\b[^"']*["']|<\/body>)/gi) || [];
    const videos = [];
    for (const block of blocks) {
      const match = block.match(/<a[^>]*class=["'][^"']*result__a[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
        || block.match(/<a[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*result__a[^"']*["'][^>]*>([\s\S]*?)<\/a>/i);
      if (!match) continue;

      let target = decodeHtml(match[1]);
      try {
        const parsed = new URL(target, "https://duckduckgo.com");
        target = parsed.searchParams.get("uddg") || target;
      } catch {}

      const id = videoId(target);
      if (!id || videos.some(item => item.id === id)) continue;

      const title = cleanText(match[2]);
      const snippet = block.match(/class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|td|div)>/i);
      if (!title) continue;

      videos.push({
        id,
        title,
        description: snippet ? cleanText(snippet[1]) : "YouTube 동영상",
        url: "https://www.youtube.com/watch?v=" + id,
        image: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg",
        source: "YouTube"
      });
    }

    const result = Response.json({ videos: videos.slice(0, 15) }, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=600" }
    });
    if (videos.length) {
      try { await cache.put(key, result.clone()); } catch {}
    }
    return result;
  } catch {
    return fail("동영상 검색에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", "VIDEO_FETCH_FAILED", 502);
  }
}