// Claude 계정 연결. 공식 CLI 명령만 쓴다. 토큰을 꺼내거나 OAuth를 직접 구현하지 않는다.
import { execFile, spawn, type ChildProcess } from 'node:child_process'

export interface AuthStatus {
  loggedIn: boolean
}

/** `claude auth status --json` 출력에서 로그인 여부만 꺼낸다(이메일 같은 개인 정보는 화면에 넘기지 않는다) */
export function parseAuthStatus(stdout: string): AuthStatus {
  try {
    return { loggedIn: JSON.parse(stdout).loggedIn === true }
  } catch {
    return { loggedIn: false }
  }
}

export function claudeAuthStatus(): Promise<AuthStatus> {
  return new Promise((resolve) => {
    // 로그인 안 된 경우 종료 코드가 0이 아닐 수 있어 stdout을 그대로 읽는다
    execFile('claude', ['auth', 'status', '--json'], { timeout: 15000 }, (_err, stdout) => resolve(parseAuthStatus(String(stdout))))
  })
}

let loginProcess: ChildProcess | null = null

/** 'Claude 계정 연결' 버튼: 브라우저에서 사람이 직접 로그인한다. 이미 진행 중이면 새로 띄우지 않는다 */
export function claudeAuthLogin(): void {
  if (loginProcess && loginProcess.exitCode === null) return
  const child = spawn('claude', ['auth', 'login', '--claudeai'], { stdio: ['pipe', 'ignore', 'ignore'] })
  child.on('error', () => (loginProcess = null))
  // 10분 안에 끝나지 않으면 정리한다
  const timer = setTimeout(() => child.kill(), 10 * 60 * 1000)
  child.on('exit', () => clearTimeout(timer))
  loginProcess = child
}
