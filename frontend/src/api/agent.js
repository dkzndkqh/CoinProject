import client from "./client";

// 에이전트 분석 요청  POST /api/agent/analyze
// 자바로 치면 RestTemplate/WebClient로 서비스 호출 메서드 하나를 만드는 것과 같다.
//
// question: 사용자가 입력한 질문 문자열 (백엔드가 1~500자로 검증)
// market:   차트에서 보고 있는 코인. 'KRW-BTC' | 'KRW-ETH'
//           백엔드는 이 값을 "힌트"로만 쓴다(문장 > 대화 이력 > 차트 힌트 > BTC 순).
//           주의: 시세 API는 소문자 'btc'를 쓰지만 여기는 'KRW-BTC' 형식이다.
// history:  최근 대화 [{role: 'user'|'assistant', content: '...'}]
//           서버는 대화를 저장하지 않아서 매 요청에 프론트가 실어 보낸다. (백엔드 상한 6개)

export async function analyze(question, market, history = []) {
  // 요청 본문(JSON). 백엔드 AnalyzeRequest 스키마의 칸 이름과 똑같이 맞춰야 한다.
  // market이 undefined면 Axios가 JSON으로 바꿀 때 그 키를 빼 주므로, 백엔드에서는 "안 보냄(None)"이된다.
  const res = await client.post("/api/agent/analyze", {
    question,
    market,
    history,
  });
  // 응답은 kind로 갈린다.
  //  - kind === 'analysis': market, stance, horizon, message, price, price_time_kst, scenario, disclaimer
  //  - kind === 'reject'  : message (코드의 고정 안내문)
  return res.data;
}
