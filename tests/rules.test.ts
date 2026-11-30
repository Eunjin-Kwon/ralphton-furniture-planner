import { describe, expect, test } from 'vitest'
import { checkRules } from '../shared/rules.ts'
import type { Layout, LayoutItem } from '../shared/types.ts'
import { catalog, examplePlan, readJson } from './helpers.ts'

const plan = examplePlan()
const answers = readJson<Record<string, any>>('samples/answers.json')
const key = (v: { rule: string; items: string[] }) => `${v.rule}:${[...v.items].sort().join('+')}`

describe('필수 5: samples/ 정답', () => {
  test.each(['sample-01.json', 'sample-02.json', 'sample-03.json'])('%s의 규칙별 위반 개수와 가구가 정답과 같다', (name) => {
    const layout = readJson<Layout>(`samples/${name}`)
    const found = checkRules(plan, layout.items, catalog()).filter((v) => v.level === 'violation')
    const answer = answers[name]
    expect(found.map(key).sort()).toEqual(answer.violations.map(key).sort())
    expect(found.filter((v) => ['R1', 'R2', 'R3'].includes(v.rule))).toHaveLength(answer.required)
    expect(found.filter((v) => ['R4', 'R5'].includes(v.rule))).toHaveLength(answer.optional)
  })
})

const item = (id: string, catalogId: string, x: number, y: number, rotation: LayoutItem['rotation'] = 0): LayoutItem => ({ id, catalogId, x, y, rotation })
const rules = (items: LayoutItem[], rule: string, extra = catalog()) => checkRules(plan, items, extra).filter((v) => v.rule === rule)

describe('R6 창문 가림(주의)', () => {
  // 작은방 2의 창문: 아래 벽(y=800, 두께 20) → 안쪽 면 y=790. 깊이 60 가구를 면에서 gap만큼 띄운다
  const box = (height: number) => [{ id: 'box', name: '상자', category: 'generic' as const, width: 100, depth: 60, height, price: 0, color: '#000' }]
  const win = plan.openings.find((o) => o.id === 'n-room2')!
  const wall = plan.walls.find((w) => w.id === win.wall)!
  const x = wall.a.x + Math.sign(wall.b.x - wall.a.x) * win.t
  const place = (gap: number) => [item('b', 'box', x, 790 - gap - 30)]

  test('높이 91cm 가구가 창문 앞 29cm에 있으면 주의 1개', () => {
    const found = rules(place(29), 'R6', box(91))
    expect(found).toHaveLength(1)
    expect(found[0].level).toBe('warning')
  })
  test('높이 90cm면 주의 없음', () => expect(rules(place(0), 'R6', box(90))).toHaveLength(0))
  test('30cm 이상 떨어지면 주의 없음', () => expect(rules(place(30), 'R6', box(91))).toHaveLength(0))
})

describe('R7 침대 옆 공간(주의)', () => {
  // 작은방 1(x 10~374). 슈퍼싱글 110×210
  const bed = item('bed', 'bed-ss', 192, 212)
  const left = item('l', 'plant', 192 - 55 - 30, 212)
  const right = item('r', 'plant', 192 + 55 + 30, 212)

  test('양쪽 옆이 모두 막히면 주의 1개', () => {
    const found = rules([bed, left, right], 'R7')
    expect(found).toEqual([expect.objectContaining({ level: 'warning', items: ['bed'] })])
  })
  test('한쪽이 60cm 비면 주의 없음', () => expect(rules([bed, left], 'R7')).toHaveLength(0))
  test('양쪽이 벽에 가까워 60cm가 안 되면 주의', () => {
    expect(rules([item('bed', 'bed-queen', 90, 212), item('r', 'plant', 200, 212)], 'R7')).toHaveLength(1)
  })
  test('러그는 옆에 있어도 막은 것으로 보지 않는다', () => {
    expect(rules([bed, item('l', 'rug', 80, 212, 90), item('r', 'rug', 300, 212, 90)], 'R7')).toHaveLength(0)
  })
  test('90도 돌리면 위·아래가 옆이다', () => {
    expect(rules([item('bed', 'bed-ss', 192, 212, 90), item('u', 'plant', 192, 130), item('d', 'plant', 192, 295)], 'R7')).toHaveLength(1)
  })
})

describe('미닫이문과 통로', () => {
  test('여닫이 범위가 없어 R3 위반이 나지 않는다', () => {
    const other = examplePlan()
    other.openings = other.openings.map((o) => (o.type === 'door' ? { id: o.id, type: 'sliding-door', wall: o.wall, t: o.t, width: o.width } : o))
    const layout = readJson<Layout>('samples/sample-02.json')
    expect(checkRules(other, layout.items, catalog()).filter((v) => v.rule === 'R3')).toHaveLength(0)
  })
})
