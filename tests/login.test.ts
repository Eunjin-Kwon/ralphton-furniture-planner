import { EventEmitter } from 'node:events'
import { describe, expect, test, vi } from 'vitest'

// 실제 로그인 명령은 실행하지 않는다. 어떤 명령을 띄우려 하는지만 기록한다.
const spawn = vi.fn(() => Object.assign(new EventEmitter(), { exitCode: null, kill: vi.fn() }))
vi.mock('node:child_process', () => ({ spawn, execFile: vi.fn() }))

describe('필수 1: Claude 계정 연결 버튼', () => {
  test('공식 명령 claude auth login --claudeai를 한 번만 띄운다', async () => {
    const { claudeAuthLogin } = await import('../server/auth.ts')
    claudeAuthLogin()
    claudeAuthLogin() // 진행 중이면 새로 띄우지 않는다
    expect(spawn).toHaveBeenCalledTimes(1)
    expect(spawn.mock.calls[0].slice(0, 2)).toEqual(['claude', ['auth', 'login', '--claudeai']])
    spawn.mock.results[0].value.emit('exit') // 정리 타이머 해제
  })
})
