const PROVIDERS = [
  "https://invidious.nerdvpn.de",
  "https://yt.chocolatemoo53.com",
  "https://invidious.tiekoetter.com"
];

function thumbnail(video) {
  const thumbs = Array.isArray(video.videoThumbnails) ? video.videoThumbnails : [];
  const preferred = thumbs.find(item => item.quality === "high") ||
    thumbs.find(item => item.quality === "medium") || thumbs[0];
  return preferred?.url || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`;
}

function normalize(video) {
  if (!video || video.type !== "video" || !video.videoId) return null;
  return {
    id: video.videoId,
    title: video.title || "제목 없음",
    description: video.description || [video.author, video.viewCountText].filter(Boolean).join(" · ") || "YouTube 동영상",
    url: `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`,
    image: thumbnail(video),
    source: video.author ? `YouTube · ${video.author}` : "YouTube"
  };
}

async function searchProvider(base, query) {
  const endpoint = new URL("/api/v1/search", base);
  endpoint.search = new URLSearchParams({ q: query, type: "video", sort_by: "relevance" });
  const response = await fetch(endpoint, {
    headers: { Accept: "application/json", "User-Agent": "namulS/1.0" },
    signal: AbortSignal.timeout(6500)
  });
  if (!response.ok) throw new Error(`HTTP_${response.status}`);
  const payload = await response.json();
  if (!Array.isArray(payload)) throw new Error("INVALID_JSON");
  const videos = payload.map(normalize).filter(Boolean);
  if (!videos.length) throw new Error("NO_VIDEO_RESULTS");
  return videos;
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

  const attempts = PROVIDERS.map(async provider => ({
    provider,
    videos: await searchProvider(provider, query)
  }));

  try {
    const winner = await Promise.any(attempts);
    const result = Response.json({
      videos: winner.videos.slice(0, 15),
      provider: new URL(winner.provider).hostname
    }, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=300" }
    });
    try { await cache.put(key, result.clone()); } catch {}
    return result;
  } catch (error) {
    const reasons = error instanceof AggregateError
      ? error.errors.map(item => String(item?.message || "UNKNOWN")).join(", ")
      : String(error?.message || "UNKNOWN");
    return fail(
      "동영상 검색 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      "ALL_VIDEO_PROVIDERS_FAILED",
      503
    );
  }
}
