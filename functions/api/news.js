export async function onRequestGet({ request }) {
  const requestUrl = new URL(request.url);
  const query = (requestUrl.searchParams.get("q") || "").trim();

  const jsonError = (error, status = 400, code = "BAD_REQUEST") =>
    Response.json({ error, code }, {
      status,
      headers: { "Cache-Control": "no-store" }
    });

  if (!query) {
    return jsonError("검색어를 입력해 주세요.", 400, "EMPTY_QUERY");
  }
  if (query.length > 160) {
    return jsonError("검색어는 160자 이하로 입력해 주세요.", 400, "QUERY_TOO_LONG");
  }

  const apiUrl = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
  apiUrl.search = new URLSearchParams({
    query,
    mode: "ArtList",
    format: "json",
    maxrecords: "18",
    sort: "DateDesc"
  });

  // Cache keys must use this Pages site's URL, not GDELT's external URL.
  const cache = caches.default;
  const cacheKey = new Request(requestUrl.toString(), { method: "GET" });

  try {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const cachedBody = await cached.clone().json();
      if (cachedBody && Array.isArray(cachedBody.articles)) {
        return Response.json(cachedBody, {
          headers: { "Cache-Control": "public, max-age=60" }
        });
      }
    }
  } catch {
    // A cache failure must not prevent a fresh upstream request.
  }

  try {
    const upstream = await fetch(apiUrl.toString(), {
      headers: { "Accept": "application/json" }
    });

    if (!upstream.ok) {
      if (upstream.status === 429) {
        return jsonError(
          "뉴스 제공 서버 요청이 많습니다. 15초 후 다시 검색해 주세요.",
          429,
          "UPSTREAM_RATE_LIMIT"
        );
      }
      return jsonError(
        "뉴스 제공 서버에 일시적인 문제가 발생했습니다.",
        502,
        "UPSTREAM_ERROR"
      );
    }

    let data;
    try {
      data = await upstream.json();
    } catch {
      return jsonError(
        "뉴스 제공 서버가 올바른 JSON을 반환하지 않았습니다.",
        502,
        "INVALID_UPSTREAM_JSON"
      );
    }

    if (!data || typeof data !== "object" || !Array.isArray(data.articles)) {
      return jsonError(
        "뉴스 제공 서버의 응답 형식이 올바르지 않습니다. 잠시 후 다시 시도해 주세요.",
        502,
        "INVALID_UPSTREAM_SHAPE"
      );
    }

    const response = Response.json(
      { articles: data.articles },
      {
        headers: {
          "Cache-Control": "public, max-age=0, s-maxage=900"
        }
      }
    );

    try {
      await cache.put(cacheKey, response.clone());
    } catch {
      // Return valid news even when edge caching is unavailable.
    }

    return response;
  } catch {
    return jsonError(
      "뉴스 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      502,
      "UPSTREAM_FETCH_FAILED"
    );
  }
}
