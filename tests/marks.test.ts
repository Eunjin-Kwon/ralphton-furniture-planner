import { describe, expect, test } from 'vitest'
import { buildMarks, marksOf } from '../src/marks.ts'
import { renderFurniture } from '../src/render2d.ts'
import type { Layout } from '../shared/types.ts'
import type { State } from '../src/store.ts'
import { catalog, examplePlan, readJson } from './helpers.ts'

describe('필수 5: 표시', () => {
  test('sample-02는 정답의 가구 5개만 빨강이다', () => {
    const layout = readJson<Layout>('samples/sample-02.json')
    const state = { plan: examplePlan(), items: layout.items, catalog: catalog() } as State
    const marks = marksOf(state)
    const red = [...marks].filter(([, m]) => m.level === 'violation').map(([id]) => id).sort()
    expect(red).toEqual(['bed-2', 'chair-1', 'desk-1', 'plant-1', 'rug-3'])
    const svg = renderFurniture(layout.items, catalog(), marks, null)
    expect(svg.split('data-level="violation"').length - 1).toBe(5)
    expect(marks.get('chair-1')!.lines[0]).toContain('R1')
  })

  test('위반과 주의가 같이 있으면 빨강이고 문장은 모두 보여 준다', () => {
    const marks = buildMarks(
      [{ rule: 'R6', level: 'warning', items: ['a'] }, { rule: 'R3', level: 'violation', items: ['a'] }],
      (id) => id,
    )
    expect(marks.get('a')).toMatchObject({ level: 'violation' })
    expect(marks.get('a')!.lines).toHaveLength(2)
  })
})
