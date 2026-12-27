export async function onRequestPost({ request, env }) {
  const fail = (error, code, status = 400) => Response.json({ error, code }, { status });
  if (!env?.AI) return fail("AI binding이 설정되지 않았습니다. Cloudflare Pages 설정에서 Workers AI 바인딩을 추가해 주세요.", "AI_BINDING_MISSING", 503);
  let body;
  try { body = await request.json(); } catch { return fail("요청 형식이 올바르지 않습니다.", "INVALID_JSON"); }
  const query = String(body?.query || "").trim().slice(0, 160);
  const sources = Array.isArray(body?.sources) ? body.sources.slice(0, 8) : [];
  if (!query || !sources.length) return fail("검색어와 검색 결과가 필요합니다.", "MISSING_INPUT");
  const clean = sources.map((s, i) => ({
    n: i + 1,
    title: String(s.title || "").slice(0, 240),
    snippet: String(s.description || "").replace(/<[^>]*>/g, "").slice(0, 900),
    url: String(s.url || "").slice(0, 500),
    source: String(s.source || "").slice(0, 100)
  })).filter(s => s.title && /^https?:\/\//i.test(s.url));
  if (!clean.length) return fail("요약할 수 있는 검색 결과가 없습니다.", "NO_VALID_SOURCES");
  const prompt = [
    "너는 한국어 검색 결과 분석 도우미다.",
    "아래 검색 결과의 제목과 짧은 설명만 근거로 질문에 답하라. 원문 전체를 읽었다고 주장하지 마라.",
    "확실하지 않은 내용은 불확실하다고 말하고, 검색 결과끼리 충돌하면 충돌한다고 밝혀라.",
    "핵심 답변을 먼저 쓰고, 이어서 공통점과 차이점 또는 핵심 포인트를 간결하게 정리하라.",
    "사실 주장 뒤에는 반드시 근거 번호를 [1], [2] 형식으로 붙여라. 근거가 없는 내용은 만들지 마라.",
    "한국어로 답하고 마크다운을 사용하라.",
    "질문: " + query,
    "검색 결과:\n" + clean.map(s => "[" + s.n + "] " + s.title + "\n출처: " + s.source + "\n설명: " + s.snippet).join("\n\n")
  ].join("\n\n");
  try {
    const result = await env.AI.run("@cf/google/gemma-4-26b-a4b-it", {
      messages: [
        { role: "system", content: "검색 결과에 근거해 답하는 신중한 한국어 리서치 도우미다. 제공된 자료 밖의 사실을 추측하지 않는다." },
        { role: "user", content: prompt }
      ],
      max_tokens: 900,
      temperature: 0.2,
      chat_template_kwargs: { enable_thinking: false }
    });
    const answer = String(result?.response || result?.result?.response || result?.choices?.[0]?.message?.content || result?.result?.choices?.[0]?.message?.content || "").trim();
    if (!answer) return fail("AI가 요약 결과를 반환하지 않았습니다. 다시 시도해 주세요.", "EMPTY_AI_RESPONSE", 502);
    return Response.json({
      answer,
      sources: clean.map(s => ({ number: s.n, title: s.title, url: s.url, source: s.source }))
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const detail = String(error?.message || error || "Unknown AI error").slice(0, 500);
    return Response.json({ error: "AI 요약 실행 실패: " + detail, code: "AI_SUMMARY_FAILED" }, { status: 502 });
  }
}
