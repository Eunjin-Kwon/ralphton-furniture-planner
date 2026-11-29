# 단계별 프롬프트

Claude 데스크톱 앱의 Code 탭에서 진행해요. 덱(PDF)은 보는 용도이고, 프롬프트는 여기서 그대로 복사해서 쓰면 돼요. 준비 0~2는 다 같이 하고, 그 뒤는 시간표대로 각자 진행해요.

## 준비 0. 환경 세팅 (11:30~)

Claude 데스크톱 앱 → Code 탭 → 폴더 선택에서 `~/Desktop/ralphton-furniture-planner`(없으면 `~/Desktop`)를 고르고, Worktree는 끈 채로, 입력창 아래 모드 선택(⌘⇧M)에서 Auto를 골라요. 어제 세팅을 마쳤으면 대부분 넘어가고, 새로 하는 건 gh 설치와 GitHub 로그인이에요.

```text
랄프톤 세팅해줘. 내 맥에 필요한 거 없으면 깔고, 이미 있으면 넘어가.
1. git 2.31 이상인지 보고, 없으면 xcode-select --install 해줘. 설치 창 뜨면 버튼은 내가 누를게
2. node 22.12 이상인지 보고, 아니면 Node 24 LTS 깔아줘. nvm, asdf, fnm 쓰고 있으면 그걸로, 없으면 brew install node@24 하고 PATH까지 잡아줘
3. gh가 없으면 brew install gh 로 깔아줘. brew가 없으면 https://cli.github.com 에서 받으라고 알려줘
4. gh auth status 로 GitHub 로그인을 확인해줘. 안 돼 있으면 내가 터미널에서 gh auth login 할 테니 기다려줘
5. git user.name이랑 user.email 비어 있으면 나한테 물어보고 넣어줘
6. ~/Desktop/ralphton-furniture-planner 가 없으면 https://github.com/hitkoo/ralphton-furniture-planner.git 를 거기에 클론해줘
7. 그 폴더에서 npm ci 돌려줘
뭐 깔기 전엔 한 줄로 먼저 말해주고, sudo 비번이나 설치 창 클릭이 필요하면 직접 하지 말고 나한테 명령어 알려주고 기다려줘. 레포 파일은 건드리지 마.
```

GitHub 로그인은 터미널 앱에서 `gh auth login`을 치고 GitHub.com → HTTPS → Git 인증 Yes → 브라우저로 로그인 순서로 골라요.

## 준비 1. gh로 포크하고 연결

웹에서 Fork를 누를 필요는 없어요. 폴더가 `~/Desktop/ralphton-furniture-planner`로 열려 있는지 보고 보내요.

```text
gh로 이 레포를 내 GitHub 계정에 포크해서 연결해줘.
1. gh auth status로 로그인됐는지 먼저 봐줘. 안 돼 있으면 내가 터미널에서 칠 명령을 알려주고 기다려줘
2. 이 폴더에서 gh repo fork --remote 로 포크해줘. 원래 주소는 upstream, 내 포크는 origin이 되게
3. git pull upstream main 해서 스타터 최신으로 받고, git push -u origin main 으로 내 포크에 푸시되는지 확인해줘
4. 마지막에 내 포크 주소를 알려줘
```

## 준비 2. 세팅 확인

```text
랄프톤 세팅 잘 됐는지 확인만 해줘. 고치지는 말고. 폴더는 ~/Desktop/ralphton-furniture-planner 야.
1. git 2.31 이상
2. node 22.12 이상
3. claude 버전이랑, claude auth status --text 로 Claude Max 계정 로그인인지
4. git user.name, user.email 들어가 있는지
5. gh auth status 로 GitHub 로그인인지, git remote -v 에서 origin이 내 포크이고 upstream이 hitkoo 레포인지
6. npm run build 에러 없는지
7. npm test 에러 없는지
8. npm run dev 띄워서 http://localhost:5173/api/health 가 {"ok":true} 나오는지 보고 서버 꺼줘
9. claude -p "OK라고만 답해" --model sonnet 하면 OK 오는지
마지막에 항목별로 ✅/❌랑 버전을 표로 보여주고, ❌ 있으면 내가 뭘 하면 되는지 한 줄씩 알려줘.
```

여기까지는 다 같이 해요. 아래부터는 각자 진행해요.

## 인터뷰로 DoD.md 채우기 (11:50~13:15)

AGENTS.md와 DoD.md의 기본 골자는 미리 채워 두었어요. 인터뷰하면서 DoD.md의 "(인터뷰로 채움)" 칸을 채워요.

```text
아직 코드 짜지 마. AGENTS.md, README.md, DoD.md, RULES.md 먼저 읽어줘.
그다음 내가 이 앱을 어떻게 만들고 싶은지 길게 말할 거야.
다 들으면 DoD.md에서 "(인터뷰로 채움)" 칸과 흐린 곳을 기준으로 클래리파이해줘.
한 번에 하나씩 묻고, 내 답은 DoD.md에 바로 반영해줘.
```

맥 받아쓰기로 입력창에 길게 말해도 돼요.

12:30쯤 중간 점검을 해요.

```text
지금 DoD.md 보여주고, 필수 1~5 중에 확인 방법이 숫자나 동작으로 안 적힌 곳 알려줘.
```

## 스펙 확정 점검 (13:15~13:30)

```text
DoD.md 읽고, 여기 적힌 확인을 다 통과하는데 실제로는 못 쓰는 앱이 되는 구멍이 있으면 하나씩 물어봐줘. 내 답으로 DoD.md 고쳐줘.
```

## 시운전 (13:30~13:50)

권한 묻는 창이 뜨지 않는지만 봐요. 기능 코드는 아직 안 짜요.

```text
/goal npm test와 npm run build를 실행하고 결과를 대화에 그대로 보여 주면 완료, 또는 3턴이 지나면 멈춰
```

끝나면 `/goal`로 상태(턴 수, 토큰)를 보고, 중간에 권한 창에서 멈추지 않았는지 확인해요.

## 14:00 /goal

모드가 Auto인지 확인하고 붙여 넣어요.

```text
/goal AGENTS.md와 DoD.md 기반으로 시뮬레이터 구현해줘. DoD.md 필수 구현의 확인 방법을 실행한 결과를 대화에 표로 보여 주고, 필수가 모두 통과하면 완료.
```

필수가 일찍 끝나면 이렇게 새로 걸어요.

```text
/goal DoD.md의 빠져도 되는 것을 위에서부터 구현해줘. 항목별 확인 결과를 대화에 보여 주면 완료
```

## 14시부터

- 상태 보기: `/goal`
- 파일이나 코드는 직접 고치지 않아요. 이상하거나 더하고 싶은 게 있으면 같은 세션에 채팅으로 말해요.

```text
(바꾸고 싶은 것)을 이렇게 바꿔줘. DoD.md에 반영하고 INTERVENTIONS.md에 적은 다음, 업데이트된 DoD대로 이어서 구현해
```

- 크게 바꿨으면: `/goal clear` 후 14:00 /goal 문장을 다시 걸어요. 업데이트된 DoD.md 기준으로 다시 돌아요.
- 모델 바꾸기: 입력창 줄 오른쪽 모델 선택(⌘⇧I)
- 충전기 꽂고, 뚜껑 열어 두고, 앱 켜 두기

## 16:45 제출

`/goal clear`로 멈춘 뒤 붙여 넣어요.

```text
제출 정리해줘. 기능 코드는 더 고치지 마.
1. ~/.claude/projects에서 이 폴더 세션 기록 jsonl 중 가장 최근 것을 logs/session.jsonl로 복사해줘. 50MB가 넘으면 gzip으로 압축해줘. 비밀번호나 토큰, 키처럼 보이는 게 들어 있으면 올리기 전에 나한테 보여줘
2. DoD.md 필수 1~5의 자동 확인을 지금 다시 실행해서 결과를 표로 보여줘
3. 오늘 /goal 도중에 내가 채팅으로 준 방향과 추가 요청이 INTERVENTIONS.md에 빠짐없이 적혔는지 대화 기록과 맞춰 보고 채워줘
4. SUBMISSION.md 빈칸을 채워줘. 사람이 브라우저에서 확인할 항목은 나한테 하나씩 물어보고 적어줘
5. DoD.md, PROGRESS.md, INTERVENTIONS.md를 보고 REPORT.md에 결과 보고서 초안을 써줘
6. 전부 커밋하고 내 포크(origin)에 푸시해줘
7. 마지막에 SUBMISSION.md의 "강사에게 보낼 내용"을 그대로 출력해줘
```

마지막에 나온 "강사에게 보낼 내용"을 복사해서 제출해요. (제출 창구는 운영진이 안내해요)

필수 제출물은 AGENTS.md와 DoD.md예요. 세션 기록(jsonl)까지 올리면 가장 좋아요. 포크는 공개 레포라 세션 기록도 공개돼요.
