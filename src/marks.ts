// 가구에 두를 테두리 색과 툴팁 문장. 2D, 3D, popover, 위반 목록이 같이 쓴다.
import { checkRules, RULE_TEXT, type Violation } from '../shared/rules.ts'
import type { State } from './store.ts'

export interface Mark {
  level: 'violation' | 'warning'
  color: string
  lines: string[]
}
export type Marks = Map<string, Mark>

export const MARK_COLORS = { violation: '#e5231b', warning: '#f2b600' }

export function buildMarks(violations: Violation[], nameOf: (id: string) => string): Marks {
  const marks: Marks = new Map()
  // 위반을 먼저 적어, 주의가 같이 있어도 빨강이 남게 한다
  for (const v of [...violations].sort((a, b) => (a.level === b.level ? a.rule.localeCompare(b.rule) : a.level === 'violation' ? -1 : 1))) {
    for (const id of v.items) {
      const mark = marks.get(id) ?? { level: v.level, color: MARK_COLORS[v.level], lines: [] }
      const other = v.items.find((x) => x !== id)
      mark.lines.push(`${v.level === 'violation' ? '위반' : '주의'} ${v.rule}: ${RULE_TEXT[v.rule]}${other ? ` (${nameOf(other)})` : ''}`)
      marks.set(id, mark)
    }
  }
  return marks
}

// 같은 상태를 여러 화면이 물어보므로 마지막 계산을 기억한다
let cache: { key: unknown[]; marks: Marks } | null = null

export function marksOf(s: State): Marks {
  const key = [s.plan, s.items, s.catalog]
  if (cache && key.every((v, i) => v === cache!.key[i])) return cache.marks
  const nameOf = (id: string) => s.catalog.find((c) => c.id === s.items.find((i) => i.id === id)?.catalogId)?.name ?? id
  const marks = s.plan ? buildMarks(checkRules(s.plan, s.items, s.catalog), nameOf) : new Map()
  cache = { key, marks }
  return marks
}
