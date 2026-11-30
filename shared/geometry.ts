// 도면 위의 도형 계산. 벽은 모두 가로 또는 세로다.
import type { DoorOpening, Opening, Plan, Point, Wall } from './types.ts'

export const EPS = 0.001

export interface Rect {
  x1: number
  y1: number
  x2: number
  y2: number
}

/** 두 사각형이 넓이가 0보다 큰 영역을 함께 차지하는가(맞닿기만 하면 아니다) */
export const rectsOverlap = (a: Rect, b: Rect) => a.x1 < b.x2 - EPS && b.x1 < a.x2 - EPS && a.y1 < b.y2 - EPS && b.y1 < a.y2 - EPS

/** 점이 다각형 안에 있는가(광선 교차법) */
export function pointInPolygon(p: Point, poly: Point[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/**
 * 사각형 전체가 다각형 안(경계 포함)에 있는가.
 * 꼭짓점 좌표로 사각형을 잘게 나누고, 조각의 중심이 모두 안에 있는지 본다(직각 다각형에서 정확하다).
 */
export function rectInPolygon(r: Rect, poly: Point[]): boolean {
  const cuts = (lo: number, hi: number, values: number[]) =>
    [lo, ...values.filter((v) => v > lo + EPS && v < hi - EPS).sort((a, b) => a - b), hi]
  const xs = cuts(r.x1, r.x2, poly.map((p) => p.x))
  const ys = cuts(r.y1, r.y2, poly.map((p) => p.y))
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      if (!pointInPolygon({ x: (xs[i] + xs[i + 1]) / 2, y: (ys[j] + ys[j + 1]) / 2 }, poly)) return false
    }
  }
  return true
}

export const findWall = (plan: Plan, opening: Opening): Wall => plan.walls.find((w) => w.id === opening.wall)!

/** 벽의 a→b 방향 단위 벡터 */
export function wallDirection(w: Wall): Point {
  const length = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)
  return { x: (w.b.x - w.a.x) / length, y: (w.b.y - w.a.y) / length }
}

/** 벽의 a에서 거리 t만큼 간 중심선 위의 점 */
export function pointOnWall(w: Wall, t: number): Point {
  const d = wallDirection(w)
  return { x: w.a.x + d.x * t, y: w.a.y + d.y * t }
}

/**
 * 문이 열리는 사분원: 경첩, 경첩에서 개구부 반대쪽 끝을 향하는 방향(along),
 * 문이 열리는 방 쪽 방향(inward), 반지름(문 폭)
 */
export function doorSwing(plan: Plan, door: DoorOpening) {
  const wall = findWall(plan, door)
  const d = wallDirection(wall)
  const sign = door.hinge === 'start' ? 1 : -1
  const hinge = pointOnWall(wall, door.t - (sign * door.width) / 2)
  // -0이 섞이지 않게 정리
  const clean = (v: number) => v + 0
  const along = { x: clean(d.x * sign), y: clean(d.y * sign) }
  let inward = { x: clean(-d.y), y: clean(d.x) }
  const room = plan.rooms.find((r) => r.id === door.opensInto)
  const probe = wall.thickness / 2 + 5
  const mid = pointOnWall(wall, door.t)
  if (room && !pointInPolygon({ x: mid.x + inward.x * probe, y: mid.y + inward.y * probe }, room.polygon)) {
    inward = { x: clean(-inward.x), y: clean(-inward.y) }
  }
  return { hinge, along, inward, radius: door.width }
}
