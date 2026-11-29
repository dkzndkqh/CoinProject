<script setup>
import { computed } from "vue";

// data: 백엔드 AnalyzeResponse 전체 (kind === 'analysis'이고 scenario가 있는 것만 받는다)
//   data.price                현재가
//   data.market               'KRW-BTC' | 'KRW-ETH'
//   data.scenario.points[]    짧은 기간부터 시간순. 마지막 점이 질문 기간
//   data.scenario.input       '4h' | '1d'
//   data.scenario.hours_ago   그 예측이 몇 시간 전 것인지
// 숫자는 전부 백엔드가 만든 값이다. 여기서는 "그림 좌표로 바꾸기"만 한다.
const props = defineProps({ data: Object });

const sc = computed(() => props.data.scenario);
const points = computed(() => sc.value.points);
const last = computed(() => points.value[points.value.length - 1]);

// ── 표시용 변환 ──
// 가격: 만 원 단위로 줄인다. 82,467,579 -> "8,247만". 자바의 NumberFormat과 같다.
const man = (v) => `${Math.round(v / 10000).toLocaleString("ko-KR")}만`;
// 퍼센트: 정수로 반올림한 값 기준. 양수에만 + 를 붙이고, 반올림해서 0이면 부호 없이 "0%".
const pct = (v) => {
  const r = Math.round(v);
  return `${r > 0 ? "+" : ""}${r}%`;
};
// 색 클래스: 반올림해서 0이면 무색(zero), 음수는 파랑, 양수는 빨강 (프로젝트 색 규칙)
const sign = (v) => {
  const r = Math.round(v);
  return r === 0 ? "zero" : r < 0 ? "neg" : "pos";
};
// "3d" -> 3일, "12h" -> 12시간
const hzText = (hz) => {
  const n = parseInt(hz, 10);
  return hz.endsWith("d") ? `${n}일` : `${n}시간`;
};
// 기간 문자열을 시간 수로: 가로축 위치를 "실제 시간 비율"로 놓기 위해 쓴다 (4h와 1d 간격이 다르다)
const hours = (hz) => parseInt(hz, 10) * (hz.endsWith("d") ? 24 : 1);

const coinName = computed(() =>
  props.data.market === "KRW-ETH" ? "이더리움" : "비트코인",
);

// ── 그래프 좌표 (SVG viewBox 300x222 기준) ──
const X0 = 10; // 지금(시작점)의 x
const X1 = 170; // 마지막 기간의 x
const Y0 = 20; // 그래프 위쪽 y
const Y1 = 186; // 그래프 아래쪽 y
const LABEL_X = 184; // 오른쪽 라벨 시작 x

// 세로축 범위: 현재가와 모든 점의 하단·상단을 포함해야 한다 (현재가가 범위 밖이어도 그려지게)
const lo = computed(() =>
  Math.min(props.data.price, ...points.value.map((p) => p.low_80)),
);
const hi = computed(() =>
  Math.max(props.data.price, ...points.value.map((p) => p.high_80)),
);
const yOf = (v) => {
  const span = hi.value - lo.value || 1; // 0으로 나누기 방지
  return Y1 - ((v - lo.value) / span) * (Y1 - Y0);
};
const xOf = (hz) => X0 + (hours(hz) / hours(last.value.horizon)) * (X1 - X0);

const nowY = computed(() => yOf(props.data.price));

// 각 기간의 좌표 묶음
const pts = computed(() =>
  points.value.map((p) => ({
    hz: p.horizon,
    x: xOf(p.horizon),
    hi: yOf(p.high_80),
    mid: yOf(p.median),
    lo: yOf(p.low_80),
  })),
);

// 띠(부채꼴) 다각형: 지금 점 -> 위쪽 선을 따라 끝까지 -> 아래쪽 선을 되돌아 오기
const fan = computed(() => {
  const up = pts.value.map((p) => `${p.x},${p.hi}`);
  const down = [...pts.value].reverse().map((p) => `${p.x},${p.lo}`);
  return [`${X0},${nowY.value}`, ...up, ...down].join(" ");
});
// 중앙값 선
const midLine = computed(() =>
  [`${X0},${nowY.value}`, ...pts.value.map((p) => `${p.x},${p.mid}`)].join(" "),
);

// 가로축 눈금: 점이 많으면 겹치므로 일부만 보여 준다. 마지막은 항상 보여 준다.
const ticks = computed(() => {
  const n = pts.value.length;
  const step = Math.ceil(n / 3);
  return pts.value.filter(
    (p, i) => i === n - 1 || ((i + 1) % step === 0 && n - 1 - i >= step),
  );
});

// 오른쪽 라벨 3개(최대/가장 가능성 높음/최소). 값이 가까우면 글자가 겹치므로 최소 간격을 벌린다.
const labels = computed(() => {
  const l = last.value;
  const items = [
    { name: "최대", v: l.high_80, p: l.high_80_vs_price_pct, y: yOf(l.high_80), big: false },
    { name: "중간값", v: l.median, p: l.median_vs_price_pct, y: yOf(l.median), big: true },
    { name: "최소", v: l.low_80, p: l.low_80_vs_price_pct, y: yOf(l.low_80), big: false },
  ];
  // 위에서 아래로 훑으며 앞 라벨과 36px 이상 떨어지게 민다
  for (let i = 1; i < items.length; i++) {
    items[i].y = Math.max(items[i].y, items[i - 1].y + 36);
  }
  // 아래로 밀려 내려가 가로축 글자(y 214)와 닿지 않게, 맨 아래 라벨을 178 이하로 올리고 위 라벨도 36px 간격을 지켜 같이 올린다
  const LIMIT = 178;
  for (let i = items.length - 1; i >= 0; i--) {
    const cap = i === items.length - 1 ? LIMIT : items[i + 1].y - 36;
    items[i].y = Math.min(items[i].y, cap);
  }
  return items;
});

// 몇 시간 전 예측인지. 1시간 미만이면 "방금".
const ago = computed(() => {
  const h = Math.round(sc.value.hours_ago);
  return h < 1 ? "방금" : `${h}시간 전`;
});
</script>

<template>
  <div class="card">
    <div class="head">
      <div class="sub">{{ coinName }} · 지금부터 {{ hzText(last.horizon) }} 뒤까지</div>
      <div class="title">예측 모델이 계산한 가격 흐름이에요</div>
    </div>

    <!-- 지금 가격: 노란색으로 그래프의 기준선과 같은 색 -->
    <div class="nowchip"><i></i>지금 가격 {{ man(data.price) }} 원</div>

    <svg
      viewBox="0 0 300 222"
      width="100%"
      role="img"
      :aria-label="`지금 ${man(data.price)} 원에서 ${hzText(last.horizon)} 뒤 최소 ${man(last.low_80)}, 중간값 ${man(last.median)}, 최대 ${man(last.high_80)}로 퍼지는 가격 예상 그래프`"
    >
      <defs>
        <!-- 띠 색: 왼쪽은 거의 투명, 오른쪽으로 갈수록 진해진다 -->
        <linearGradient id="fan" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" class="g0" />
          <stop offset="1" class="g1" />
        </linearGradient>
      </defs>

      <!-- 눈금 세로선 -->
      <line v-for="t in ticks" :key="t.hz" :x1="t.x" y1="14" :x2="t.x" y2="196" class="grid" />

      <polygon :points="fan" fill="url(#fan)" />
      <polyline :points="midLine" class="mid" />

      <!-- 지금 가격 기준선: 굵은 노란 선 -->
      <line :x1="X0" :y1="nowY" :x2="X1 + 10" :y2="nowY" class="now" />
      <circle :cx="X0" :cy="nowY" r="7" class="nowdot" />

      <!-- 마지막 기간의 끝점 3개 -->
      <circle :cx="X1" :cy="yOf(last.high_80)" r="4" class="edge" />
      <circle :cx="X1" :cy="yOf(last.low_80)" r="4" class="edge" />
      <circle :cx="X1" :cy="yOf(last.median)" r="6" class="middot" />

      <!-- 오른쪽 라벨: 값 + 현재가 대비 %, 그 아래 이름 -->
      <g v-for="l in labels" :key="l.name">
        <text :x="LABEL_X" :y="l.y" :class="['val', { big: l.big }]">
          {{ man(l.v) }}
          <tspan :class="['pct', sign(l.p)]">{{ pct(l.p) }}</tspan>
        </text>
        <text :x="LABEL_X" :y="l.y + 15" class="name">{{ l.name }}</text>
      </g>

      <!-- 가로축 -->
      <text :x="X0" y="214" class="axis now-txt">지금</text>
      <text v-for="(t, i) in ticks" :key="'a' + t.hz" :x="t.x" y="214" class="axis" text-anchor="middle">
        {{ i === ticks.length - 1 ? hzText(t.hz) + " 뒤" : hzText(t.hz) }}
      </text>
    </svg>

    <div class="legend">
      <span><b class="sw now-sw"></b>지금 가격</span>
      <span><b class="sw mid-sw"></b>중간값</span>
      <span><b class="sw fan-sw"></b>최소~최대 범위</span>
    </div>

    <div class="note">
      최소·최대는 예측 모델이 시뮬레이션 300번 중 가장 극단적인 10%씩을 뺀 값이라, 이 밖으로 벗어날 수도 있어요.
      참고용이고 먼 예측은 자주 빗나갔어요. 투자 권유가 아닙니다.
      <span class="meta">{{ sc.input === "4h" ? "4시간봉" : "일봉" }} 기반 · {{ ago }} 계산</span>
    </div>
  </div>
</template>

<style scoped>
/* 지금 가격 색. 화이트 모드는 노랑이 안 보이므로 진한 주황, 다크 모드는 밝은 노랑 */
.card {
  --now: #d97706;
  margin-top: 8px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
:root[data-theme="dark"] .card {
  --now: #fbbf24;
}
.sub {
  font-size: 12px;
  color: var(--muted);
}
.title {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.4;
}
.nowchip {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  border-radius: 999px;
  background: var(--now);
  color: #1c1500;
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.nowchip i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #1c1500;
}

svg {
  display: block;
  font-family: inherit;
}
.g0 {
  stop-color: var(--tab-active-bg);
  stop-opacity: 0.08;
}
.g1 {
  stop-color: var(--tab-active-bg);
  stop-opacity: 0.5;
}
.grid {
  stroke: var(--border);
  stroke-width: 1;
}
.mid {
  fill: none;
  stroke: var(--text);
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.now {
  stroke: var(--now);
  stroke-width: 3;
  stroke-linecap: round;
}
.nowdot {
  fill: var(--now);
  stroke: var(--panel);
  stroke-width: 3;
}
.edge {
  fill: var(--tab-active-bg);
}
.middot {
  fill: var(--text);
  stroke: var(--panel);
  stroke-width: 3;
}
.val {
  font-size: 14px;
  font-weight: 700;
  fill: var(--text);
}
.val.big {
  font-size: 16px;
}
.pct {
  font-size: 12px;
}
.pct.pos {
  fill: var(--up);
}
.pct.neg {
  fill: var(--down);
}
.pct.zero {
  fill: var(--muted);
}
.name,
.axis {
  font-size: 12px;
  fill: var(--muted);
}
/* SVG 글자는 fill, 일반 HTML 글자는 color가 글자색이라 둘 다 지정한다 */
.now-txt {
  fill: var(--now);
  color: var(--now);
  font-weight: 700;
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  font-size: 12px;
  color: var(--muted);
}
.sw {
  display: inline-block;
  width: 14px;
  vertical-align: middle;
  margin-right: 5px;
}
.now-sw {
  height: 3px;
  background: var(--now);
}
.mid-sw {
  height: 3px;
  background: var(--text);
}
.fan-sw {
  height: 10px;
  background: var(--tab-active-bg);
  opacity: 0.5;
}
.note {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--track);
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
}
.meta {
  display: block;
  margin-top: 4px;
  font-size: 11px;
}
</style>
