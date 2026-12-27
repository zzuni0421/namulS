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
  const isCompare = body?.mode === "compare";
  const isCredibility = body?.mode === "credibility";
  const isAgent = body?.mode === "agent";
  const isGraph = body?.mode === "graph";
  const prompt = [
    "너는 검색 결과를 근거로 답하는 신중한 한국어 리서치 분석가다.",
    "검색 결과의 제목과 짧은 설명만 근거로 사용하고 원문 전체를 읽었다고 주장하지 마라.",
    "질문과 직접 관련된 자료만 사용하고 근거가 부족하면 자료 부족을 명확히 밝혀라.",
    isCredibility
      ? "이번 작업은 개별 출처 점검이다. 제공된 제목·설명·URL만 근거로 다음 항목을 구분해 분석하라: 1) 도메인에서 확인할 수 있는 단서(공식 기관 도메인 등은 형식만 언급하고 진위 확정 금지) 2) 자료 유형의 추정(공식 발표·언론 보도·개인 의견·상업 홍보 등은 근거가 있을 때만) 3) 내용의 구체성·검증 가능성 4) 이해관계나 광고성 가능성을 의심할 만한 문구(실제 근거가 있을 때만) 5) 원문에서 추가로 확인할 사항. 신뢰도 점수나 등급을 만들지 말고, HTTPS는 연결 암호화일 뿐 작성자의 신뢰성을 보증하지 않는다고 설명하라. 검색 결과에 정보가 없으면 확인 불가라고 밝혀라. 특정 출처를 안전·위험 또는 진실·거짓으로 단정하지 마라."
      : isCompare
      ? "이번 작업은 출처 비교다. 다음 순서로 분석하라: 1) 여러 출처가 공통으로 말하는 내용 2) 출처마다 다르게 강조하거나 설명하는 내용 3) 실제로 서로 충돌하는 주장(자료에 명시된 경우에만) 4) 제공된 요약만으로 판단할 수 없는 부분. 단순히 설명이 없다는 것을 의견 차이로 해석하지 마라. 숫자·날짜·인과관계가 다르면 어느 출처가 무엇을 말하는지 각각 표시하고, 근거가 없으면 모른다고 하라. 마지막에 확인이 필요한 점을 짧게 정리하라."
      : isGraph
        ? "이번 작업은 검색 결과의 개념 관계 분석이다. 자료 제목과 설명에 실제로 나타난 개념만 사용해 공통 주제, 반복적으로 함께 등장하는 개념, 서로 연결되는 관점, 자료만으로 알 수 없는 점을 구분해 설명하라. 단어가 함께 등장한다는 사실만으로 인과관계나 직접적인 연관성이 입증되었다고 주장하지 마라. 핵심 개념과 연결 관계를 한국어로 간결하게 해석하고 각 주장 뒤에 근거 자료 번호를 붙여라."
      : isAgent
        ? "이번 작업은 다단계 AI 리서치 보고서다. 사용자의 조사 목표에 맞춰 1) 핵심 결론 2) 주요 발견 3) 쟁점과 서로 다른 관점 4) 근거가 충분한 내용과 추가 검증이 필요한 내용 5) 다음 조사 제안을 구성하라. 자료 제목과 설명에 없는 세부 사실·통계·인용을 만들지 마라. 검색 결과에 없는 정보는 확인할 수 없다고 밝혀라. 보고서답게 충분히 구체적으로 작성하되 제공된 자료의 범위를 명시하라."
      : isFollowup
        ? "후속 질문에 직접 답하고 앞선 문맥을 유지하라. 답변을 불필요하게 반복하지 말고 근거가 없으면 모른다고 밝혀라."
        : "검색어에 바로 답하는 간결한 요약을 작성하라.",
    "사실 주장 뒤에는 실제로 사용한 검색 결과 번호만 [1], [2] 형식으로 붙여라. 인용 번호를 만들거나 자료 내용을 추측하지 마라.",
    "한국어로 답하고 읽기 쉬운 소제목과 목록을 사용하라.",
    "검색어: " + query,
    "검색 결과:",
    ...clean.map(s => "[" + s.n + "] " + s.title + "\n출처: " + s.source + "\n설명: " + s.snippet),
    isFollowup ? "기존 답변: " + String(body?.answer || "").slice(0, 5000) : "",
    isFollowup ? "대화 문맥:\n" + (Array.isArray(body?.messages) ? body.messages.slice(-8).map(m => (m.role === "assistant" ? "AI: " : "사용자: ") + String(m.content || "").slice(0, 1200)).join("\n") : "") : ""
  ].filter(Boolean).join("\n\n");
  try {
    const result = await env.AI.run("@cf/google/gemma-4-26b-a4b-it", {
      messages: [
        { role: "system", content: "검색 결과에 근거해 답하는 신중한 한국어 리서치 도우미다. 제공된 자료 밖의 사실을 추측하지 않는다." },
        { role: "user", content: prompt }
      ],
      max_tokens: isAgent ? 1800 : isGraph ? 750 : 900,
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
