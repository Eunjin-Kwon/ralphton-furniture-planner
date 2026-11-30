import { describe, expect, test } from 'vitest'
import { buildModel, walkStep } from '../src/model3d.ts'
import { examplePlan } from './helpers.ts'

const { walls } = buildModel(examplePlan(), [], [])
// 여러 걸음 걷기
const walk = (x: number, z: number, dx: number, dz: number, steps: number) => {
  let at = { x, z }
  for (let i = 0; i < steps; i++) at = walkStep(walls, at, dx, dz)
  return at
}

describe('필수 8: 사람 시점', () => {
  test('벽 쪽으로 걸으면 벽 앞에서 멈춘다', () => {
    // 작은방 1에서 왼쪽 바깥벽(안쪽 면 x=10)으로
    const at = walk(192, 100, -10, 0, 60)
    expect(at.x).toBeGreaterThan(10)
    expect(at.x).toBeLessThan(45)
  })
  test('비스듬히 부딪히면 벽을 따라 미끄러진다', () => {
    const at = walk(40, 100, -10, 5, 20)
    expect(at.x).toBeGreaterThan(10)
    expect(at.z).toBeGreaterThan(150)
  })
  test('문 자리는 지나가고, 창문은 지나가지 못한다', () => {
    // 작은방 1 → 거실: 문 중심 z=330, 벽 x=380
    expect(walk(300, 330, 10, 0, 20).x).toBeGreaterThan(420)
    // 거실의 바닥까지 닿는 큰 창(아래 벽 z=800)
    expect(walk(530, 700, 0, 10, 30).z).toBeLessThan(800)
  })
})
