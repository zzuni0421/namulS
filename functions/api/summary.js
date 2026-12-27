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
  const isFollowup = body?.mode === "followup";
  const prompt = [
    "너는 검색 의도를 정확히 파악하는 한국어 검색 분석가다.",
    "가장 중요한 규칙: 검색어와 직접 관련된 자료만 사용하라. 단어가 제목이나 본문에 우연히 등장했다는 이유만으로 관련 자료로 취급하지 마라.",
    "검색어가 '사람'처럼 일반적인 보통명사 하나라면, 기본적으로 그 단어의 일반적인 의미와 정의를 설명하라. 같은 단어를 이름으로 쓰는 노래, 회사, 예술 작품, 인물 등은 사용자가 그런 의미를 묻지 않는 한 제외하라.",
    "검색 결과 중 질문의 핵심 주제를 직접 다루는 자료가 아니면 근거로 인용하지 마라. 관련 자료가 부족하면 억지로 내용을 채우지 말고 자료가 부족하다고 말하라.",
    "서로 다른 의미가 실제로 검색 의도상 중요할 때만 의미를 구분하라. 단순히 검색 결과에 여러 고유명사가 섞였다는 이유로 의미 목록을 만들지 마라.",
    "검색 결과의 제목과 짧은 설명만 근거로 답하라. 원문 전체를 읽었다고 주장하지 마라.",
    "어원, 과학적 분류, 날짜, 수치처럼 구체적인 사실은 해당 내용을 직접 뒷받침하는 자료가 있을 때만 말하라. 근거가 약하면 생략하라.",
    "첫 문단에서 질문에 바로 답하라. 불필요한 서론, 억지로 만든 분류, 반복적인 요약을 피하고 핵심만 간결하게 작성하라.",
    "사실 주장 뒤에는 실제로 사용한 검색 결과 번호만 [1], [2] 형식으로 붙여라. 사용하지 않은 자료는 인용하지 마라.",
    "한국어로 답하고 필요한 경우에만 짧은 제목과 목록을 사용하라.",
    "질문: " + query,
    "검색 결과:",
    ...clean.map(s => "[" + s.n + "] " + s.title + "\\n출처: " + s.source + "\\n설명: " + s.snippet),
    isFollowup ? "기존 답변: " + String(body?.answer || "").slice(0, 5000) : "",
    isFollowup ? "대화 문맥:\\n" + (Array.isArray(body?.messages) ? body.messages.slice(-8).map(m => (m.role === "assistant" ? "AI: " : "사용자: ") + String(m.content || "").slice(0, 1200)).join("\\n") : "") : "",
    isFollowup ? "후속 질문에 직접 답하고 앞선 문맥을 유지하라. 답변을 불필요하게 반복하지 말고 근거가 없으면 모른다고 밝혀라." : ""
  ].filter(Boolean).join("\\n\\n");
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
