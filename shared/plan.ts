// 도면 계산: 면적, 벽 길이, 검사, 축척 보정. 화면과 서버가 같이 쓴다.
import type { Layout, Plan, Point, Room, Wall } from './types.ts'

/** 다각형 넓이(㎠). 신발끈 공식 */
export function polygonArea(poly: Point[]): number {
  let sum = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    sum += a.x * b.y - b.x * a.y
  }
  return Math.abs(sum) / 2
}

export const roomArea = (room: Room) => polygonArea(room.polygon)

/** ㎠ → 평 (평 = ㎡ ÷ 3.3058) */
export const toPyeong = (cm2: number) => cm2 / 10000 / 3.3058

export const areaLabel = (cm2: number) => `${(cm2 / 10000).toFixed(1)}㎡ (${toPyeong(cm2).toFixed(1)}평)`

export const wallLength = (w: Wall) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)

// 비스듬한 정도가 이 값(cm) 이하면 직각으로 바로잡는다
const SKEW_LIMIT = 3

/**
 * Claude가 만든 도면을 쓰기 전에 검사한다. 문제가 있으면 한국어 이유를 담아 던진다.
 * 거의 직각인 벽은 바로잡은 새 도면을 돌려준다.
 */
export function validatePlan(input: unknown): Plan {
  const fail = (why: string): never => {
    throw new Error(`도면 검사 실패: ${why}`)
  }
  const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v)
  const num = (v: unknown, where: string) => (typeof v === 'number' && Number.isFinite(v) ? v : fail(`${where} 값이 숫자가 아닙니다`))
  const positive = (v: unknown, where: string) => (num(v, where) > 0 ? (v as number) : fail(`${where} 값이 0 이하입니다`))
  const text = (v: unknown, where: string) => (typeof v === 'string' && v ? v : fail(`${where} 항목이 없습니다`))
  const point = (v: unknown, where: string): Point => {
    if (!isObj(v)) return fail(`${where} 좌표가 없습니다`)
    return { x: num(v.x, where), y: num(v.y, where) }
  }
  const list = (v: unknown, where: string): any[] => (Array.isArray(v) ? v : fail(`${where} 목록이 없습니다`))
  const unique = (ids: string[], where: string) => {
    if (new Set(ids).size !== ids.length) fail(`${where} id가 겹칩니다`)
  }

  if (!isObj(input)) return fail('JSON 객체가 아닙니다')

  const walls: Wall[] = list(input.walls, '벽(walls)').map((w, i) => {
    const a = point(w?.a, `벽 ${i + 1}의 a`)
    const b = point(w?.b, `벽 ${i + 1}의 b`)
    const dx = Math.abs(a.x - b.x)
    const dy = Math.abs(a.y - b.y)
    if (Math.min(dx, dy) > SKEW_LIMIT) fail(`벽 ${i + 1}이 직각이 아닙니다(사선 벽은 지원하지 않음)`)
    if (Math.max(dx, dy) === 0) fail(`벽 ${i + 1}의 길이가 0입니다`)
    if (dx <= dy) b.x = a.x
    else b.y = a.y
    return { id: text(w?.id, `벽 ${i + 1}의 id`), a, b, thickness: positive(w?.thickness, `벽 ${i + 1}의 두께`) }
  })
  if (walls.length === 0) fail('벽이 없습니다')
  unique(walls.map((w) => w.id), '벽')

  const rooms: Room[] = list(input.rooms, '방(rooms)').map((r, i) => {
    const polygon = list(r?.polygon, `방 ${i + 1}의 polygon`).map((p) => point(p, `방 ${i + 1}의 꼭짓점`))
    if (polygon.length < 3) fail(`방 ${i + 1}의 꼭짓점이 3개 미만입니다`)
    if (polygonArea(polygon) <= 0) fail(`방 ${i + 1}의 넓이가 0입니다`)
    return { id: text(r?.id, `방 ${i + 1}의 id`), name: text(r?.name, `방 ${i + 1}의 이름`), polygon }
  })
  if (rooms.length === 0) fail('방이 없습니다')
  unique(rooms.map((r) => r.id), '방')

  const openings = list(input.openings, '문·창문(openings)').map((o, i) => {
    const label = `개구부 ${i + 1}`
    const id = text(o?.id, `${label}의 id`)
    const wall = walls.find((w) => w.id === o.wall) ?? fail(`${label}이 없는 벽(${String(o.wall)})을 가리킵니다`)
    const width = positive(o.width, `${label}의 폭`)
    const t = num(o.t, `${label}의 t`)
    if (t - width / 2 < -5 || t + width / 2 > wallLength(wall) + 5) fail(`${label}이 벽 밖으로 나갑니다`)
    const base = { id, wall: wall.id, t, width }
    if (o.type === 'door') {
      if (o.hinge !== 'start' && o.hinge !== 'end') fail(`${label}의 경첩(hinge) 값이 잘못됐습니다`)
      if (!rooms.some((r) => r.id === o.opensInto)) fail(`${label}이 없는 방(${String(o.opensInto)})으로 열립니다`)
      return { ...base, type: 'door' as const, hinge: o.hinge as 'start' | 'end', opensInto: o.opensInto as string }
    }
    if (o.type === 'window' || o.type === 'sliding-door' || o.type === 'passage') {
      return { ...base, type: o.type as 'window' | 'sliding-door' | 'passage' }
    }
    return fail(`${label}의 종류(${String(o.type)})를 알 수 없습니다`)
  })
  unique(openings.map((o) => o.id), '개구부')

  return {
    name: typeof input.name === 'string' && input.name ? input.name : '이름 없는 도면',
    ceilingHeight: input.ceilingHeight === undefined ? 230 : positive(input.ceilingHeight, '천장 높이'),
    walls,
    openings,
    rooms,
  }
}

/**
 * 벽 하나의 실제 길이(cm)를 받아 도면 전체를 같은 비율로 늘이거나 줄인다.
 * 놓인 가구는 위치만 따라가고, 가구 크기와 천장 높이는 그대로다.
 */
export function scalePlan(plan: Plan, layout: Layout, wallId: string, realLength: number): { plan: Plan; layout: Layout } {
  const wall = plan.walls.find((w) => w.id === wallId)
  if (!wall) throw new Error('고른 벽이 없습니다')
  if (!Number.isFinite(realLength) || realLength <= 0) throw new Error('길이는 0보다 커야 합니다')
  const k = realLength / wallLength(wall)
  // 소수 오차가 쌓이지 않게 0.01cm에서 반올림
  const s = (v: number) => Math.round(v * k * 100) / 100
  const sp = (p: Point): Point => ({ x: s(p.x), y: s(p.y) })
  return {
    plan: {
      ...plan,
      walls: plan.walls.map((w) => ({ ...w, a: sp(w.a), b: sp(w.b), thickness: s(w.thickness) })),
      openings: plan.openings.map((o) => ({ ...o, t: s(o.t), width: s(o.width) })),
      rooms: plan.rooms.map((r) => ({ ...r, polygon: r.polygon.map(sp) })),
    },
    layout: { ...layout, items: layout.items.map((i) => ({ ...i, x: s(i.x), y: s(i.y) })) },
  }
}
