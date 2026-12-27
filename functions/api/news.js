export async function onRequestGet({ request }) {
  const requestUrl = new URL(request.url);
  const query = (requestUrl.searchParams.get("q") || "").trim();

  if (!query) {
    return Response.json({ error: "검색어를 입력해 주세요." }, { status: 400 });
  }
  if (query.length > 160) {
    return Response.json({ error: "검색어는 160자 이하로 입력해 주세요." }, { status: 400 });
  }

  const apiUrl = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
  apiUrl.search = new URLSearchParams({
    query,
    mode: "ArtList",
    format: "json",
    maxrecords: "18",
    sort: "DateDesc"
  });

  // Cache successful searches for 15 minutes to reduce requests to GDELT.
  const cache = caches.default;
  const cacheKey = new Request(apiUrl.toString(), { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) {
    return new Response(cached.body, {
      status: cached.status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=60"
      }
    });
  }

  try {
    const upstream = await fetch(apiUrl.toString(), {
      headers: { "Accept": "application/json" }
    });

    if (!upstream.ok) {
      if (upstream.status === 429) {
        return Response.json(
          { error: "뉴스 제공 서버 요청이 많습니다. 10~20초 후 다시 검색해 주세요." },
          { status: 429, headers: { "Retry-After": "15", "Cache-Control": "no-store" } }
        );
      }
      return Response.json(
        { error: "뉴스 제공 서버에 일시적인 문제가 발생했습니다. 잠시 후 다시 시도해 주세요." },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }

    const body = await upstream.text();
    // Validate JSON before caching or returning it.
    JSON.parse(body);
    const response = new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=0, s-maxage=900"
      }
    });

    await cache.put(cacheKey, response.clone());
    return response;
  } catch {
    return Response.json(
      { error: "뉴스 서버 응답을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
