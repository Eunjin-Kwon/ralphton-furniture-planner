// 배치 규칙 검사. 정의는 RULES.md. R1~R5는 위반(빨강), R6~R7은 주의(노랑).
import { doorSwing, EPS, findWall, pointInPolygon, pointOnWall, rectInPolygon, rectsOverlap, wallDirection, type Rect } from './geometry.ts'
import { footprint } from './layout.ts'
import type { CatalogItem, DoorOpening, LayoutItem, Plan, WindowOpening } from './types.ts'

export const RULE_TEXT = {
  R1: '다른 가구와 겹쳐요',
  R2: '한 방 안에 있지 않아요(벽에 걸치거나 집 밖)',
  R3: '문이 열리는 자리를 막아요',
  R4: '문·서랍 앞 60cm가 막혀 있어요',
  R5: '아기 침대가 창문 바로 앞에 있어요',
  R6: '창문을 가려요',
  R7: '침대 옆 60cm 공간이 양쪽 모두 막혔어요',
} as const

export type RuleId = keyof typeof RULE_TEXT

export interface Violation {
  rule: RuleId
  level: 'violation' | 'warning'
  items: string[]
}

const LOW = 2 // 이 높이 이하는 낮은 가구(러그)
const FRONT_CLEAR = 60
const CRIB_WINDOW = 60
const WINDOW_VIEW = 30
const TALL = 90
const BED_SIDE = 60

/** 정면 변에 붙은, 깊이 d의 직사각형 */
function frontZone(r: Rect, rotation: LayoutItem['rotation'], d: number): Rect {
  if (rotation === 0) return { ...r, y1: r.y2, y2: r.y2 + d }
  if (rotation === 180) return { ...r, y2: r.y1, y1: r.y1 - d }
  if (rotation === 90) return { ...r, x2: r.x1, x1: r.x1 - d }
  return { ...r, x1: r.x2, x2: r.x2 + d }
}

/** 문이 열리는 사분원과 직사각형이 겹치는가. 경첩을 원점으로 한 좌표(along, inward)에서 본다 */
function hitsSwing(plan: Plan, door: DoorOpening, r: Rect): boolean {
  const s = doorSwing(plan, door)
  const range = (dir: { x: number; y: number }) => {
    const values = [
      (r.x1 - s.hinge.x) * dir.x + (r.y1 - s.hinge.y) * dir.y,
      (r.x2 - s.hinge.x) * dir.x + (r.y2 - s.hinge.y) * dir.y,
    ]
    return [Math.max(0, Math.min(...values)), Math.max(...values)]
  }
  const [a1, a2] = range(s.along)
  const [b1, b2] = range(s.inward)
  // 사분면 안에서 경첩에 가장 가까운 점이 반지름보다 안쪽이면 겹친다
  return a2 > a1 + EPS && b2 > b1 + EPS && Math.hypot(a1, b1) < s.radius - EPS
}

/** 직사각형이 어느 문의 여닫이 자리에든 걸치는가 */
export const doorSwingHits = (plan: Plan, r: Rect) => plan.openings.some((o) => o.type === 'door' && hitsSwing(plan, o, r))

/**
 * 창문 앞 직사각형들. 벽 중심선에서 from만큼 떨어진 곳부터 to까지, 방이 있는 쪽으로.
 * 양쪽에 방이 있으면 두 개가 나온다.
 */
function windowZones(plan: Plan, win: WindowOpening, from: 'center' | 'face', depth: number): Rect[] {
  const wall = findWall(plan, win)
  const d = wallDirection(wall)
  const a = pointOnWall(wall, win.t - win.width / 2)
  const b = pointOnWall(wall, win.t + win.width / 2)
  const mid = pointOnWall(wall, win.t)
  const half = wall.thickness / 2
  const start = from === 'face' ? half : 0
  return [1, -1].flatMap((side) => {
    const n = { x: -d.y * side, y: d.x * side }
    const probe = { x: mid.x + n.x * (half + 5), y: mid.y + n.y * (half + 5) }
    if (!plan.rooms.some((r) => pointInPolygon(probe, r.polygon))) return []
    const xs = [a.x + n.x * start, b.x + n.x * (start + depth)]
    const ys = [a.y + n.y * start, b.y + n.y * (start + depth)]
    return [{ x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) }]
  })
}

export function checkRules(plan: Plan, items: LayoutItem[], catalog: CatalogItem[]): Violation[] {
  const placed = items.flatMap((item) => {
    const spec = catalog.find((c) => c.id === item.catalogId)
    return spec ? [{ item, spec, rect: footprint(item, spec), low: spec.height <= LOW }] : []
  })
  const solid = placed.filter((p) => !p.low)
  const found: Violation[] = []
  const add = (rule: RuleId, ...ids: string[]) =>
    found.push({ rule, level: rule === 'R6' || rule === 'R7' ? 'warning' : 'violation', items: ids })

  // R1: 겹친 한 쌍당 1개
  solid.forEach((p, i) => solid.slice(i + 1).forEach((q) => rectsOverlap(p.rect, q.rect) && add('R1', p.item.id, q.item.id)))

  const doors = plan.openings.filter((o): o is DoorOpening => o.type === 'door')
  const windows = plan.openings.filter((o): o is WindowOpening => o.type === 'window')

  for (const p of placed) {
    const id = p.item.id
    const category = p.spec.category
    // R2: 낮은 가구에도 적용
    if (!plan.rooms.some((r) => rectInPolygon(p.rect, r.polygon))) add('R2', id)
    // R5: 아기 침대와 창문
    if (category === 'crib' && windows.some((w) => windowZones(plan, w, 'center', CRIB_WINDOW).some((z) => rectsOverlap(p.rect, z)))) add('R5', id)
    if (p.low) continue
    // R3: 가구 하나당 1개
    if (doors.some((d) => hitsSwing(plan, d, p.rect))) add('R3', id)
    // R4: 앞이 막힌 가구를 센다
    if (['wardrobe', 'dresser', 'fridge', 'washer'].includes(category)) {
      const zone = frontZone(p.rect, p.item.rotation, FRONT_CLEAR)
      if (solid.some((q) => q !== p && rectsOverlap(zone, q.rect))) add('R4', id)
    }
    // R6: 창문 앞의 높은 가구
    if (p.spec.height > TALL && windows.some((w) => windowZones(plan, w, 'face', WINDOW_VIEW).some((z) => rectsOverlap(p.rect, z)))) add('R6', id)
    // R7: 침대의 긴 옆면 양쪽
    if (category === 'bed') {
      const room = plan.rooms.find((r) => pointInPolygon(p.item, r.polygon))
      const r = p.rect
      const sides: Rect[] =
        p.item.rotation % 180 === 0
          ? [{ ...r, x2: r.x1, x1: r.x1 - BED_SIDE }, { ...r, x1: r.x2, x2: r.x2 + BED_SIDE }]
          : [{ ...r, y2: r.y1, y1: r.y1 - BED_SIDE }, { ...r, y1: r.y2, y2: r.y2 + BED_SIDE }]
      const free = (z: Rect) => !!room && rectInPolygon(z, room.polygon) && !solid.some((q) => q !== p && rectsOverlap(z, q.rect))
      if (!sides.some(free)) add('R7', id)
    }
  }
  return found
}
