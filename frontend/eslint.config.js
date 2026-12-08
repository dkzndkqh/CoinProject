// ESLint 설정(flat config). 코드를 실행하지 않고 읽기만 해서 실수를 찾아 주는 검사기다.
// 자바의 Checkstyle·SpotBugs 같은 정적 분석 도구에 해당한다.
import js from "@eslint/js";
import pluginVue from "eslint-plugin-vue";
import globals from "globals";

export default [
  // 검사하지 않을 폴더: 빌드 결과물
  { ignores: ["dist/**"] },

  // JS 기본 규칙 모음(안 쓰는 변수, 정의되지 않은 변수 등 명백한 실수 위주)
  js.configs.recommended,

  // Vue 규칙 중 "essential": 실제 오류를 일으킬 수 있는 것만 잡는다.
  // 스타일(속성 순서, 줄바꿈 모양 등)까지 강제하는 규칙은 일부러 쓰지 않았다.
  ...pluginVue.configs["flat/essential"],

  // 이 프로젝트는 브라우저에서 도는 코드라 window, document, WebSocket 같은 전역 변수를 허용한다.
  {
    languageOptions: {
      globals: globals.browser,
    },
  },
];
