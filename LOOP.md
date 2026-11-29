# Loop 규칙

> 템플릿이다. "직접 채울 것"을 채운다. 루프는 Claude Code의 `/goal`로 돌린다. goal은 한 세션 안에서 완료 조건을 채울 때까지 턴을 이어 간다. 세 시간 동안 대화가 길어지므로 진행 상황은 PROGRESS.md에, 지킬 규칙은 이 파일과 AGENTS.md, DoD.md에 남긴다.

## 작업 범위

- 필수 기능 1~5를 먼저 끝낸다. 선택 기능은 DoD.md의 필수 항목이 모두 통과한 뒤에만 시작한다.
- 범위 밖 기능은 만들지 않는다(README.md 참고).

## 한 턴에 하는 일

1. AGENTS.md, LOOP.md, PROGRESS.md, INTERVENTIONS.md를 읽는다.
2. PROGRESS.md의 할 일 중 가장 위의 하나를 고른다.
3. 구현한다.
4. DoD.md에 적힌 그 항목의 확인 명령을 실행하고, 결과를 대화에 그대로 보여 준다.
5. 결과를 PROGRESS.md에 적는다.
6. 확인을 통과했으면 커밋한다. 커밋 메시지는 직접 정한다: (직접 채울 것)

## 멈추는 조건 (직접 채울 것)

- 다 끝났다고 보는 조건: DoD.md의 필수 항목이 모두 통과
- 멈추는 조건 예: 같은 확인이 3번 연속 실패하면 멈추고 PROGRESS.md에 막힌 이유를 적는다.
- 턴 상한: (직접 채울 것. goal에는 턴 수나 시간 상한이 따로 없으므로 /goal 문장에 "또는 N턴이 지나면 멈춘다"처럼 넣는다)
- 16:45가 되면 사람이 `/goal clear`로 멈춘다.

## 14시에 걸 /goal 문장 (직접 채울 것)

`/goal` 뒤에 붙일 완료 조건을 4,000자 안으로 적는다. 완료 여부는 별도의 작은 모델이 지금까지의 대화만 보고 판정한다. 명령을 직접 돌리거나 파일을 읽지 않으므로, 확인 명령의 결과를 대화에 출력해서 보여 달라고 적는다.

```text
(여기에 /goal 뒤에 붙일 문장)
```

## 실행

```bash
cd ~/Desktop/ralphton-furniture-planner
claude --permission-mode auto
```

- 세션이 열리면 `/goal 문장`을 붙여 넣는다. 걸자마자 첫 턴이 시작된다.
- auto 모드를 쓸 수 없는 계정이면 이렇게 연다: `claude --permission-mode acceptEdits --allowedTools "Bash(npm *)" "Bash(npx *)" "Bash(node *)" "Bash(git *)" "Bash(ls *)" "Bash(cat *)"`
- 상태 보기: `/goal` (조건, 경과 시간, 판정한 턴 수, 토큰 사용량, 최근 판정 이유)
- 멈추기: `/goal clear`. 돌고 있을 때 메시지를 보내면 다음 턴이 바로 시작된다.
- 끝나면 `/export`로 대화 기록을 저장해 실행 로그로 제출한다.
- 공식 문서: https://code.claude.com/docs/en/goal

## 사람이 개입할 때

- 루프 중에 사람이 코드를 직접 고쳐도 된다(가재 모자). 고쳤으면 바로 INTERVENTIONS.md에 적는다.
- 코드보다 이 파일, AGENTS.md, PROGRESS.md를 고쳐서 루프를 바로잡는 것이 먼저다. 고친 뒤 "AGENTS.md 바뀐 거 다시 읽고 이어서 해"처럼 말하면 된다.
