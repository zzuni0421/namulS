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

    // A free keyless mode is available for testing and light use.
    // Configure TAVILY_API_KEY as a Cloudflare secret for the monthly free quota.
    if (env?.TAVILY_API_KEY) {
      headers.Authorization = "Bearer " + env.TAVILY_API_KEY;
    } else {
      headers["X-Tavily-Access-Mode"] = "keyless";
    }

    const upstream = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers,
      body: JSON.stringify({
        query,
        search_depth: "basic",
        topic: "general",
        max_results: 20,
        include_answer: false,
        include_raw_content: false
      }),
      signal: AbortSignal.timeout(15000)
    });

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const limited = upstream.status === 429;
      return fail(
        limited
          ? "Tavily 무료 검색 사용량 제한에 도달했습니다. 잠시 후 다시 시도하거나 무료 API 키를 연결해 주세요."
          : "Tavily 웹 검색 서버가 응답하지 않습니다. 잠시 후 다시 시도해 주세요.",
        limited ? "TAVILY_RATE_LIMIT" : "TAVILY_SEARCH_ERROR",
        limited ? 429 : 502,
        { upstreamStatus: upstream.status }
      );
    }

    const results = (Array.isArray(payload.results) ? payload.results : [])
      .map((item, index) => ({
        id: item.url || String(index),
        title: item.title || "제목 없음",
        description: item.content || "",
        url: item.url || "",
        source: (() => {
          try { return new URL(item.url).hostname.replace(/^www\./, ""); }
          catch { return "웹"; }
        })(),
        score: Number.isFinite(Number(item.score)) ? Math.round(Number(item.score) * 100) : 0,
        publishedAt: item.published_date || ""
      }))
      .filter(item => item.title && /^https?:\/\//i.test(item.url));

    const response = Response.json({
      results,
      page: 0,
      hasMore: false,
      safeSearch: safe,
      provider: "Tavily"
    }, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=600" }
    });

    if (results.length) {
      try { await cache.put(cacheKey, response.clone()); } catch {}
    }
    return response;
  } catch (error) {
    return fail("Tavily 웹 검색에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", "TAVILY_SEARCH_FETCH_FAILED", 502, {
      detail: error?.name || "FetchError"
    });
  }
}
