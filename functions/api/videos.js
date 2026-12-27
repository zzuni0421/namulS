export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim();

  const fail = (error, code, status = 400) => Response.json(
    { error, code, videos: [] },
    { status, headers: { "Cache-Control": "no-store" } }
  );

  if (!query) return fail("검색어를 입력해 주세요.", "EMPTY_QUERY");
  if (query.length > 120) return fail("검색어가 너무 깁니다.", "QUERY_TOO_LONG");

  const apiKey = env.YOUTUBE_API_KEY;
  if (!apiKey) {
    return fail(
      "YouTube API 키가 설정되지 않았습니다. Cloudflare Pages 환경 변수에 YOUTUBE_API_KEY를 등록해 주세요.",
      "YOUTUBE_API_KEY_MISSING",
      503
    );
  }

  const cache = caches.default;
  const cacheUrl = new URL(request.url);
  cacheUrl.searchParams.delete("key");
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });

  try {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  } catch {}

  try {
    const apiUrl = new URL("https://youtube.googleapis.com/youtube/v3/search");
    apiUrl.search = new URLSearchParams({
      part: "snippet",
      type: "video",
      q: query,
      maxResults: "15",
      regionCode: "KR",
      relevanceLanguage: "ko",
      safeSearch: "moderate",
      key: apiKey
    });

    const response = await fetch(apiUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000)
    });

    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      const reason = payload?.error?.errors?.[0]?.reason || "";
      const status = payload?.error?.status || "";

      if (reason === "quotaExceeded" || status === "RESOURCE_EXHAUSTED") {
        return fail("오늘의 YouTube 검색 API 무료 할당량을 모두 사용했습니다. 내일 다시 시도해 주세요.", "YOUTUBE_QUOTA_EXCEEDED", 429);
      }
      if (reason === "keyInvalid" || status === "INVALID_ARGUMENT") {
        return fail("YouTube API 키가 올바르지 않거나 API 설정을 확인해야 합니다.", "YOUTUBE_API_KEY_INVALID", 502);
      }
      if (reason === "accessNotConfigured" || status === "PERMISSION_DENIED") {
        return fail("Google Cloud에서 YouTube Data API v3가 활성화되어 있는지 확인해 주세요.", "YOUTUBE_API_NOT_ENABLED", 502);
      }
      return fail("YouTube API 요청이 실패했습니다.", "YOUTUBE_API_ERROR", 502);
    }

    const videos = (payload.items || [])
      .filter(item => item.id?.kind === "youtube#video" && item.id?.videoId)
      .map(item => {
        const snippet = item.snippet || {};
        const id = item.id.videoId;
        const thumbs = snippet.thumbnails || {};
        const image = thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url ||
          `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

        return {
          id,
          title: snippet.title || "제목 없음",
          description: [snippet.channelTitle, snippet.description].filter(Boolean).join(" · "),
          url: `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`,
          image,
          source: snippet.channelTitle ? `YouTube · ${snippet.channelTitle}` : "YouTube",
          publishedAt: snippet.publishedAt || ""
        };
      });

    const result = Response.json({ videos }, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=300" }
    });

    try { await cache.put(cacheKey, result.clone()); } catch {}
    return result;
  } catch {
    return fail("YouTube 검색 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", "YOUTUBE_FETCH_FAILED", 502);
  }
}
