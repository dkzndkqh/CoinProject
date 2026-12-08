<script setup>
import { ref, computed, nextTick } from "vue";
import { analyze } from "../api/agent";
import ScenarioCard from "./ScenarioCard.vue";

// props: 부모(App.vue)가 내려주는 읽기 전용 값. 자바로 치면 생성자로 받은 final 필드와 같다.
// market: 지금 차트에 보이는 코인 ('KRW-BTC' | 'KRW-ETH'). 백엔드에는 "힌트"로만 전달된다.
// coin: {name, glyph, color...} 코인 정보, quote: {price, pct, cls...} 현재 시세. 둘 다 표시 전용이다.
const props = defineProps({ market: String, coin: Object, quote: Object });

// emit: 자식 → 부모 방향 알림. 부모는 템플릿에서 @analyzed="..."로 받는다.
// 자바로 치면 부모가 넘겨준 리스너(Consumer)를 호출하는 것과 같다.
const emit = defineEmits(["analyzed"]);

// 대화 목록. 항목 모양: { role: 'user' | 'assistant', content: '글', data: 분석 응답 또는 null }
// ref([])는 "값이 바뀌면 화면을 다시 그려 주는" 배열이다.
const messages = ref([]);
const input = ref(""); // 입력창 내용 (v-model로 양방향 연결)
const loading = ref(false); // 응답 기다리는 중인지. true면 입력·버튼 잠금
const error = ref(""); // 실패 문구. 대화에는 넣지 않는다(history에 섞이면 안 됨)
const listEl = ref(null); // 대화 목록 DOM. 새 글이 오면 맨 아래로 스크롤하려고 쓴다

// 서버에 보낼 최근 대화. 서버는 대화를 저장하지 않으므로 매번 우리가 실어 보낸다.
// 백엔드는 {role, content}만 받으므로 data(분석 객체)는 빼고, 상한 6개로 자른다.
// computed: 값이 의존하는 messages가 바뀔 때만 다시 계산되는 "자동 갱신 getter"다.
const history = computed(() =>
  messages.value.slice(-6).map((m) => ({ role: m.role, content: m.content })),
);

// 맨 아래로 스크롤. 글이 DOM에 그려진 "다음 틱"에 해야 scrollHeight가 새 높이로 계산된다.
async function scrollBottom() {
  await nextTick();
  if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight;
}

async function send() {
  const question = input.value.trim();
  if (!question || loading.value) return; // 빈 입력, 중복 전송 방지

  // 중요: history는 "이번 질문을 넣기 전" 대화여야 한다. 질문은 question으로 따로 가기 때문이다.
  // 그래서 push 하기 전에 먼저 복사해 둔다.
  const prev = history.value;

  messages.value.push({ role: "user", content: question, data: null });
  input.value = "";
  error.value = "";
  loading.value = true;
  scrollBottom();

  try {
    const res = await analyze(question, props.market, prev);
    // kind가 reject든 analysis든 message에 화면에 보여줄 글이 들어 있다.
    messages.value.push({ role: "assistant", content: res.message, data: res });
    // 분석 답변이고 예측(scenario)이 있을 때만 부모에게 알린다.
    // reject나 scenario가 null이면 emit하지 않으므로 부모의 기존 띠가 유지된다.
    if (res.kind === "analysis" && res.scenario) emit("analyzed", res);
  } catch (e) {
    // 422(검증 실패), 네트워크 오류 등. 백엔드 에러 모양은 {"error": {"code", "message"}}
    error.value =
      e.response?.data?.error?.message ??
      "답변을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
  } finally {
    // 자바의 finally와 같다. 성공이든 실패든 잠금을 푼다.
    loading.value = false;
    scrollBottom();
  }
}

// 엔터로 전송. 한글은 조합 중(isComposing)에 엔터가 한 번 더 들어와 마지막 글자가 중복 전송되는 문제가 있어서
// 조합 중일 때는 무시한다. Shift+Enter는 줄바꿈용이라 전송하지 않는다.
function onEnter(e) {
  if (e.isComposing || e.shiftKey) return;
  e.preventDefault(); // textarea 기본 동작(줄바꿈)을 막는다
  send();
}
</script>

<template>
  <aside class="chat">
    <header class="chat-head">AI 분석</header>

    <!-- 모바일 전용 한 줄: 어느 코인의 분석인지 + 현재가. 데스크톱은 왼쪽 차트 패널에 이미 보이므로 숨긴다 -->
    <div v-if="coin" class="chat-quote">
      <span class="q-coin">
        <span class="q-dot" :style="{ background: coin.color }">{{
          coin.glyph
        }}</span>
        <b>{{ coin.name }}</b>
      </span>
      <span v-if="quote" :class="quote.cls">
        <b>{{ quote.price }}</b> <small>{{ quote.pct }}</small>
      </span>
    </div>

    <!-- 대화 목록. ref="listEl"로 위 listEl 변수와 이 DOM이 연결된다 -->
    <div ref="listEl" class="list">
      <p v-if="!messages.length" class="empty">
        BTC·ETH에 대해 물어보세요.<br />예: "비트코인 지금 사도 돼?", "ETH 3일 뒤
        전망은?"
      </p>

      <div v-for="(m, i) in messages" :key="i" class="msg" :class="m.role">
        <!-- 분석 답변이면 의견 배지와 기준 기간을 위에 붙인다. reject(거절 안내)는 배지 없음 -->
        <div v-if="m.data?.kind === 'analysis'" class="meta">
          <span class="stance" :class="m.data.stance">{{ m.data.stance }}</span>
          <span>{{ m.data.horizon }} 기준</span>
        </div>
        <!-- white-space: pre-wrap 덕분에 답변 속 줄바꿈이 그대로 보인다 -->
        <div class="text">{{ m.content }}</div>
        <!-- 예측이 없으면 scenario가 null이라 카드를 그리지 않는다 -->
        <ScenarioCard
          v-if="m.data?.kind === 'analysis' && m.data.scenario"
          :data="m.data"
        />
        <div v-if="m.data?.kind === 'analysis'" class="foot">
          {{ m.data.disclaimer }}
        </div>
      </div>

      <div v-if="loading" class="msg assistant">
        <div class="text">분석 중…</div>
      </div>
      <div v-if="error" class="err">{{ error }}</div>
    </div>

    <!-- 입력창. maxlength는 백엔드 검증(500자)과 맞춘다 -->
    <div class="inputbar">
      <textarea
        v-model="input"
        rows="2"
        maxlength="500"
        placeholder="질문을 입력하세요"
        :disabled="loading"
        @keydown.enter="onEnter"
      ></textarea>
      <button :disabled="loading || !input.trim()" @click="send">전송</button>
    </div>
  </aside>
</template>

<style scoped>
.chat {
  width: 380px;
  flex: none; /* 차트 쪽이 줄어들어도 이 폭은 고정 */
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 14px;
}
.chat-head {
  font-weight: 700;
  margin-bottom: 10px;
}
.chat-quote {
  display: none; /* 데스크톱에서는 숨김 */
}
.up {
  color: var(--up);
}
.down {
  color: var(--down);
}
.list {
  flex: 1;
  min-height: 0;
  overflow-y: auto; /* 대화가 길어지면 이 칸만 스크롤 */
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.empty {
  margin: auto 0;
  text-align: center;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.6;
}
.msg {
  max-width: 92%;
  padding: 9px 12px;
  border-radius: 10px;
  font-size: 14px;
  line-height: 1.55;
}
.msg.user {
  align-self: flex-end;
  background: var(--tab-active-bg);
  color: var(--tab-active-text);
}
.msg.assistant {
  align-self: flex-start;
  background: var(--track);
  width: 100%; /* 그래프 폭을 최대한 확보 */
}
.text {
  white-space: pre-wrap;
  word-break: break-word;
}
.meta {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 12px;
  color: var(--muted);
  margin-bottom: 4px;
}
.stance {
  padding: 1px 8px;
  border-radius: 999px;
  font-weight: 700;
  color: #fff;
  background: var(--muted); /* 관망 */
}
.stance.매수 {
  background: var(--up);
}
.stance.매도 {
  background: var(--down);
}
.foot {
  margin-top: 6px;
  font-size: 11px;
  color: var(--muted);
}
.err {
  font-size: 13px;
  color: var(--up);
}
.inputbar {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
.inputbar textarea {
  flex: 1;
  resize: none;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text);
  font-size: 14px;
}
.inputbar button {
  padding: 0 16px;
  border: none;
  border-radius: 8px;
  background: var(--tab-active-bg);
  color: var(--tab-active-text);
  cursor: pointer;
}
.inputbar button:disabled {
  opacity: 0.5;
  cursor: default;
}

/* 모바일: 하단 탭으로 전환되어 혼자 화면을 채우므로 폭 고정을 푼다 */
@media (max-width: 640px) {
  .chat {
    width: auto;
    flex: 1;
  }
  /* 아이폰 사파리는 입력칸 글자가 16px 미만이면 포커스 때 화면을 멋대로 확대한다 */
  .inputbar textarea {
    font-size: 16px;
  }
  .inputbar button {
    padding: 0 20px; /* 터치하기 좋게 조금 넓힘 */
  }
  /* 하단 탭에 이미 "AI 분석"이 있으므로 제목 대신 코인·현재가 한 줄을 보여 준다 */
  .chat-head {
    display: none;
  }
  .chat-quote {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-bottom: 10px;
    margin-bottom: 10px;
    border-bottom: 1px solid var(--border);
    font-variant-numeric: tabular-nums;
  }
  .q-coin {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .q-dot {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 700;
    color: #fff;
  }
}
</style>
