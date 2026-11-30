import { describe, expect, test } from 'vitest'
import { applyOps, arrangeByChat, parseReply } from '../shared/chat.ts'
import { checkRules } from '../shared/rules.ts'
import { catalog, examplePlan } from './helpers.ts'

const plan = examplePlan()
const input = { plan, items: [], catalog: catalog(), message: '책상 놓아 줘' }
const good = { reply: '작은방 1에 책상을 놓았어요.', ops: [{ op: 'add', catalogId: 'desk', x: 192, y: 212, rotation: 0 }] }
const bad = { reply: '놓았어요.', ops: [{ op: 'add', catalogId: 'desk', x: 0, y: 0, rotation: 0 }] }

// Claude는 부르지 않고 정해 둔 응답을 넣는다
const fake = (...replies: unknown[]) => {
  const prompts: string[] = []
  return { prompts, ask: async (p: string) => (prompts.push(p), replies[Math.min(prompts.length - 1, replies.length - 1)]) }
}

describe('필수 6: 말로 가구 배치', () => {
  test('위반 없는 요청은 적용된다', async () => {
    const result = await arrangeByChat(input, fake(good).ask)
    const items = applyOps([], result.ops, catalog())
    expect(items).toEqual([{ id: 'desk-1', catalogId: 'desk', x: 192, y: 212, rotation: 0 }])
    expect(checkRules(plan, items, catalog()).filter((v) => v.level === 'violation')).toEqual([])
    expect(result.dropped).toEqual([])
  })

  test('위반이 나면 이유를 돌려주고 다시 요청해, 고쳐진 배치를 쓴다', async () => {
    const f = fake(bad, good)
    const result = await arrangeByChat(input, f.ask)
    expect(f.prompts).toHaveLength(2)
    expect(f.prompts[1]).toContain('R2')
    expect(result.ops).toEqual(good.ops)
  })

  test('3번 모두 위반이면 그 가구는 적용하지 않고 알려 준다', async () => {
    const f = fake(bad)
    const result = await arrangeByChat(input, f.ask)
    expect(f.prompts).toHaveLength(3)
    expect(result.ops).toEqual([])
    expect(result.dropped).toHaveLength(1)
  })

  test('원래 있던 위반은 막지 않고, 목록에 없는 가구와 없는 id는 무시한다', async () => {
    const items = [{ id: 'old', catalogId: 'desk', x: 0, y: 0, rotation: 0 as const }]
    const reply = { reply: 'ok', ops: [...good.ops, { op: 'add', catalogId: 'rocket', x: 1, y: 1 }, { op: 'remove', id: 'nope' }] }
    const result = await arrangeByChat({ ...input, items }, fake(reply).ask)
    expect(result.ops).toEqual(good.ops)
  })

  test('이동과 삭제를 적용한다', () => {
    const items = [{ id: 'a', catalogId: 'desk', x: 1, y: 1, rotation: 0 as const }, { id: 'b', catalogId: 'chair', x: 2, y: 2, rotation: 0 as const }]
    const { ops } = parseReply({ reply: '', ops: [{ op: 'move', id: 'a', x: 100, y: 120, rotation: 90 }, { op: 'remove', id: 'b' }] }, items, catalog())
    expect(applyOps(items, ops, catalog())).toEqual([{ id: 'a', catalogId: 'desk', x: 100, y: 120, rotation: 90 }])
  })
})
