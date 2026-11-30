import { describe, expect, test } from 'vitest'
import { decorRect, findDecorSpot } from '../shared/decorSpot.ts'
import { doorSwingHits } from '../shared/rules.ts'
import { rectInPolygon, rectsOverlap } from '../shared/geometry.ts'
import { footprint } from '../shared/layout.ts'
import type { Layout, LayoutItem } from '../shared/types.ts'
import { catalog, examplePlan, readJson } from './helpers.ts'

const plan = examplePlan()
const free = (items: LayoutItem[], spot: NonNullable<ReturnType<typeof findDecorSpot>>) => {
  const rect = decorRect(spot)
  expect(plan.rooms.some((r) => rectInPolygon(rect, r.polygon))).toBe(true)
  expect(doorSwingHits(plan, rect)).toBe(false)
  for (const item of items) {
    const spec = catalog().find((c) => c.id === item.catalogId)!
    if (spec.height > 2) expect(rectsOverlap(rect, footprint(item, spec)), item.id).toBe(false)
  }
}

describe('필수 9: 장식 자리', () => {
  test('가구, 벽, 문 열리는 자리와 겹치지 않는 곳을 고른다', () => {
    const items = readJson<Layout>('samples/sample-01.json').items
    free(items, findDecorSpot(plan, items, catalog())!)
  })
  test('트리 자리에 가구를 놓으면 다른 곳으로 비켜난다', () => {
    const first = findDecorSpot(plan, [], catalog())!
    const items: LayoutItem[] = [{ id: 'sofa', catalogId: 'sofa-3', x: first.x, y: first.y, rotation: 0 }]
    const next = findDecorSpot(plan, items, catalog(), first)!
    expect([next.x, next.y]).not.toEqual([first.x, first.y])
    free(items, next)
  })
  test('자리가 그대로 비어 있으면 움직이지 않는다', () => {
    const first = findDecorSpot(plan, [], catalog())!
    expect(findDecorSpot(plan, [], catalog(), first)).toEqual(first)
  })
})
