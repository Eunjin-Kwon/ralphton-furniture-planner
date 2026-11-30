import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, test } from 'vitest'
import { parseAuthStatus } from '../server/auth.ts'
import { extractJson } from '../server/claude.ts'
import { createService } from '../server/service.ts'
import { examplePlan, readJson } from './helpers.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))

// Claude는 부르지 않는다. 정답 파일을 응답 대신 넣는다.
function setup(opts: { loggedIn?: boolean; planReply?: () => unknown; storageDir?: string } = {}) {
  const storageDir = opts.storageDir ?? mkdtempSync(join(tmpdir(), 'rfp-'))
  dirs.push(storageDir)
  let calls = 0
  const service = createService({
    root,
    storageDir,
    authStatus: async () => ({ loggedIn: opts.loggedIn ?? true }),
    startLogin: () => {},
    convertPlan: async () => {
      calls++
      return opts.planReply ? opts.planReply() : examplePlan()
    },
    convertProduct: async () => (readJson<any>('data/products/expected.json'))['sofa.png'],
  })
  return { service, storageDir, calls: () => calls }
}
const image = { mediaType: 'image/png', data: 'AAAA' }

describe('필수 1: 평면도 변환', () => {
  test('변환 결과가 새 도면으로 저장되고 마지막 도면이 된다', async () => {
    const { service } = setup()
    const saved = await service.uploadPlan(image)
    expect(saved.plan.rooms).toHaveLength(5)
    expect(saved.layout.items).toEqual([])
    expect((await service.listPlans()).plans.map((p) => p.id)).toEqual(['example', saved.id])
    expect((await service.listPlans()).lastPlanId).toBe(saved.id)
  })

  test('잘못된 변환 결과는 거절되고 기존 도면이 그대로다', async () => {
    const { service } = setup({
      planReply: () => ({ ...examplePlan(), rooms: undefined }),
    })
    const before = await service.getPlan('example')
    await expect(service.uploadPlan(image)).rejects.toThrow()
    expect((await service.listPlans()).plans).toHaveLength(1)
    expect(await service.getPlan('example')).toEqual(before)
  })

  test('로그인 안 된 상태에서는 변환하지 않는다', async () => {
    const { service, calls } = setup({ loggedIn: false })
    await expect(service.uploadPlan(image)).rejects.toThrow('로그인')
    await expect(service.readProduct(image)).rejects.toThrow('로그인')
    expect(calls()).toBe(0)
  })

  test('이미지가 아닌 파일은 거절한다', async () => {
    const { service, calls } = setup()
    await expect(service.uploadPlan({ mediaType: 'text/plain', data: 'AAAA' })).rejects.toThrow('이미지')
    expect(calls()).toBe(0)
  })

  test('축척 보정해 저장해도 data/의 정답 파일은 바뀌지 않는다', async () => {
    const { service } = setup()
    const { plan, layout } = await service.getPlan('example')
    await service.savePlan('example', { ...plan, name: '보정됨' }, layout)
    expect((await service.getPlan('example')).plan.name).toBe('보정됨')
    expect(examplePlan().name).not.toBe('보정됨')
  })

  test('경로를 벗어나는 도면 id는 거절한다', async () => {
    const { service } = setup()
    await expect(service.getPlan('../../etc')).rejects.toThrow()
  })

  test('claude auth status 출력에서 로그인 여부만 읽는다', () => {
    expect(parseAuthStatus('{"loggedIn":true,"email":"a@b.c"}')).toEqual({ loggedIn: true })
    expect(parseAuthStatus('{"loggedIn":false}')).toEqual({ loggedIn: false })
    expect(parseAuthStatus('깨진 출력')).toEqual({ loggedIn: false })
  })

  test('답변에 설명이나 코드 블록이 섞여도 JSON을 꺼낸다', () => {
    expect(extractJson('결과입니다.\n```json\n{"a":{"b":1}}\n```')).toEqual({ a: { b: 1 } })
    expect(() => extractJson('JSON 없음')).toThrow()
  })
})
