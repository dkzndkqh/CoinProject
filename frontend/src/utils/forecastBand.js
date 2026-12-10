// 채팅 분석 답변의 scenario를 차트에 그릴 "예측 띠" 데이터로 바꾸는 순수 함수 모음.
// 차트(Lightweight Charts)의 가로축은 시각 비례가 아니라 "몇 번째 칸"이라서,
// 미래도 현재 봉 길이(step)마다 한 칸씩 빈틈없이 점을 만들어 줘야 간격이 일정하다.
// (일목 구름의 미래 구름도 같은 방식이다)

const FUTURE_SEC = 7 * 86400; // 오른쪽 여백은 항상 7일치로 고정한다(질문 기간이 달라도 차트가 출렁이지 않게)

// "2026-12-08 16:00 KST" -> epoch 초. 백엔드가 화면용 문자열로 줘서 프론트에서 바꾼다.
// "2026-12-08T16:00+09:00" 형태로 만들면 Date.parse가 시간대까지 읽는다.
export function kstToSec(text) {
  return Math.floor(
    Date.parse(text.replace(" KST", "+09:00").replace(" ", "T")) / 1000,
  );
}

// scenario: 백엔드 응답의 scenario. lastSec: 마지막 캔들의 시각(초), lastClose: 그 종가, step: 봉 길이(초)
// 반환: { mid, high, low, fill, tail, last, futureSlots } 또는 쓸 점이 없으면 null
//   mid/high/low: 중앙값·80% 상단·하단 선 데이터, fill: 두 선 사이 칠하기용, tail: 여백 채우는 빈 점
export function buildBand(scenario, lastSec, lastClose, step) {
  // 칸 번호(0=마지막 캔들) -> 그 칸의 값. 0번은 "지금 가격"에서 띠가 시작하도록 세 값을 같게 둔다.
  const known = new Map([
    [0, { median: lastClose, low: lastClose, high: lastClose }],
  ]);
  const horizonOf = new Map(); // 칸 번호 -> "1d" 같은 기간 이름(마커 글자용)
  for (const p of scenario.points) {
    // 예측 목표 시각이 지금 봉에서 몇 칸 뒤인지(반올림). 1d 봉에서 4h 점처럼 한 칸 안이면 0이 되어 버린다.
    const slot = Math.round((kstToSec(p.target_time_kst) - lastSec) / step);
    if (slot >= 1) {
      known.set(slot, { median: p.median, low: p.low_80, high: p.high_80 });
      horizonOf.set(slot, p.horizon);
    }
  }

  const slots = [...known.keys()].sort((a, b) => a - b);
  const last = slots[slots.length - 1];
  if (last < 1) return null; // 앞으로의 점이 하나도 없다

  const mid = [];
  const high = [];
  const low = [];
  const fill = [];
  // 모델이 준 점 사이는 직선으로 이어 채운다. (ponytail: 점 사이 실제 경로는 모르므로 직선 보간, 모델이 칸별 값을 주면 교체)
  let i = 0;
  for (let k = 0; k <= last; k++) {
    while (slots[i + 1] < k) i++; // k가 속한 구간 [slots[i], slots[i+1]]
    const a = known.get(slots[i]);
    const b = known.get(slots[i + 1]);
    const t = (k - slots[i]) / (slots[i + 1] - slots[i]);
    const lerp = (x, y) => x + (y - x) * t;
    const time = lastSec + k * step;
    const m = lerp(a.median, b.median);
    const h = lerp(a.high, b.high);
    const l = lerp(a.low, b.low);
    mid.push({ time, value: m });
    high.push({ time, value: h });
    low.push({ time, value: l });
    fill.push({ time, upper: h, lower: l });
  }

  // 질문 기간 뒤 ~ 7일까지는 값 없는 빈 점(whitespace)으로 칸만 만들어 여백을 확보한다
  const futureSlots = Math.max(last, Math.round(FUTURE_SEC / step));
  const tail = [];
  for (let k = last + 1; k <= futureSlots; k++) {
    tail.push({ time: lastSec + k * step });
  }
  // 기간 마커: 일 단위 점(1d, 2d...)과 마지막 점에만 찍는다.
  // 4h 입력은 4h·8h·12h 점이 붙어 있어서 전부 찍으면 글자가 겹친다.
  const marks = [];
  for (const [slot, h] of horizonOf) {
    if (h.endsWith("d") || slot === last) {
      marks.push({ time: lastSec + slot * step, text: horizonText(h) });
    }
  }
  marks.sort((a, b) => a.time - b.time); // 마커는 시간순이어야 한다

  // end: 띠 끝 점의 값(가격 눈금 라벨용)
  return { mid, high, low, fill, tail, last, futureSlots, marks, end: known.get(last) };
}

// "1d" -> "1일", "12h" -> "12시간"
export function horizonText(h) {
  return h.endsWith("d") ? `${h.slice(0, -1)}일` : `${h.slice(0, -1)}시간`;
}
