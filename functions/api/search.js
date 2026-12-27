export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim();
  const safe = url.searchParams.get("safe") !== "off";
  const fail = (error, code, status = 400, extra = {}) =>
    Response.json({ error, code, results: [], ...extra }, {
      status,
      headers: { "Cache-Control": "no-store" }
    });

  if (!query) return fail("검색어를 입력해 주세요.", "EMPTY_QUERY");
  if (query.length > 160) return fail("검색어는 160자 이하로 입력해 주세요.", "QUERY_TOO_LONG");

  const cache = caches.default;
  const cacheUrl = new URL(request.url);
  cacheUrl.searchParams.delete("page");
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
  try {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  } catch {}

  try {
    const headers = {
      "Content-Type": "application/json",
      "Accept": "application/json"
    };
    // No key is required for light testing. A free Firecrawl key raises the rate limit.
    if (env?.FIRECRAWL_API_KEY) {
      headers.Authorization = "Bearer " + env.FIRECRAWL_API_KEY;
    }

    const upstream = await fetch("https://api.firecrawl.dev/v2/search", {
      method: "POST",
      headers,
      body: JSON.stringify({
        query,
        limit: 20,
        sources: ["web"],
        country: "KR",
        lang: "ko",
        scrapeOptions: { formats: ["summary"] }
      }),
      signal: AbortSignal.timeout(20000)
    });

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok || payload.success === false) {
      const limited = upstream.status === 429;
      return fail(
        limited
          ? "Firecrawl 검색 요청이 잠시 제한됐습니다. 잠시 후 다시 시도해 주세요."
          : "Firecrawl 웹 검색 서버가 응답하지 않습니다.",
        limited ? "FIRECRAWL_RATE_LIMIT" : "FIRECRAWL_SEARCH_ERROR",
        limited ? 429 : 502,
        { upstreamStatus: upstream.status }
      );
    }

    const webResults = Array.isArray(payload.data?.web)
      ? payload.data.web
      : Array.isArray(payload.data) ? payload.data : [];

    const results = webResults.map((item, index) => ({
      id: item.url || String(index),
      title: item.title || "제목 없음",
      description: item.description || item.metadata?.description || item.summary || "",
      url: item.url || "",
      source: (() => {
        try { return new URL(item.url).hostname.replace(/^www\./, ""); }
        catch { return "웹"; }
      })(),
      score: Number.isFinite(Number(item.score)) ? Math.round(Number(item.score) * 100) : 0,
      publishedAt: item.metadata?.publishedTime || item.metadata?.publishedAt || ""
    })).filter(item => item.title && /^https?:\/\//i.test(item.url));

    const response = Response.json({
      results,
      page: 0,
      hasMore: false,
      safeSearch: safe,
      provider: "Firecrawl"
    }, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=600" }
    });

    if (results.length) {
      try { await cache.put(cacheKey, response.clone()); } catch {}
    }
    return response;
  } catch (error) {
    return fail("Firecrawl 웹 검색에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", "FIRECRAWL_SEARCH_FETCH_FAILED", 502, {
      detail: error?.name || "FetchError"
    });
  }
}
