import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, test } from 'vitest'
import { createService } from '../server/service.ts'
import { addToRoom, footprint, largestRoom, snapPosition } from '../shared/layout.ts'
import type { Layout } from '../shared/types.ts'
import { catalog, examplePlan, readJson } from './helpers.ts'

const plan = examplePlan()
const spec = (id: string) => catalog().find((c) => c.id === id)!

describe('필수 4: 가구 추가와 이동', () => {
  test('가구는 지정한 방의 가운데에, 방이 없으면 가장 넓은 방에 놓인다', () => {
    const inSmall = addToRoom(plan, [], spec('desk'), 'r-room1')
    expect(inSmall).toMatchObject({ catalogId: 'desk', x: 192, y: 212, rotation: 0 })
    expect(largestRoom(plan).id).toBe('r-living')
    expect(addToRoom(plan, [], spec('desk'), null)).toMatchObject({ x: 570, y: 400 })
    expect(addToRoom(plan, [inSmall], spec('desk'), 'r-room1').id).not.toBe(inSmall.id)
  })

  test('바닥 크기는 실제 cm이고 90도로 돌리면 가로·세로가 바뀐다', () => {
    const sofa = spec('sofa-3')
    expect(footprint({ x: 0, y: 0, rotation: 0 }, sofa)).toEqual({ x1: -105, y1: -46, x2: 105, y2: 46 })
    expect(footprint({ x: 0, y: 0, rotation: 270 }, sofa)).toEqual({ x1: -46, y1: -105, x2: 46, y2: 105 })
  })

  test('이동은 5cm 단위다', () => {
    expect(snapPosition(plan, spec('desk'), 0, { x: 197, y: 233 })).toEqual({ x: 195, y: 235 })
  })

  test('벽에서 10cm 안이면 벽에 붙고, 그보다 멀면 붙지 않는다', () => {
    // 작은방 1의 왼쪽 안쪽 면 x=10, 위쪽 y=10. 책상은 140×70
    expect(snapPosition(plan, spec('desk'), 0, { x: 90, y: 200 }).x).toBe(80) // 10cm 떨어짐 → 붙음
    expect(snapPosition(plan, spec('desk'), 0, { x: 95, y: 200 }).x).toBe(95) // 15cm → 그대로
    expect(snapPosition(plan, spec('desk'), 0, { x: 200, y: 52 }).y).toBe(45)
    expect(snapPosition(plan, spec('desk'), 0, { x: 76, y: 200 }).x).toBe(80) // 살짝 넘어가도 붙음
  })
})

const root = fileURLToPath(new URL('..', import.meta.url))
const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))
const expected = readJson<Record<string, any>>('data/products/expected.json')
const image = { mediaType: 'image/png', data: 'AAAA' }

function service(storageDir = mkdtempSync(join(tmpdir(), 'rfp-')), reply: unknown = null) {
  dirs.push(storageDir)
  let next = 0
  return {
    storageDir,
    api: createService({
      root, storageDir,
      authStatus: async () => ({ loggedIn: true }),
      startLogin: () => {},
      convertPlan: async () => plan,
      // Claude 대신 정답 파일을 차례로 돌려준다
      convertProduct: async () => reply ?? expected[['sofa.png', 'crib.png', 'wardrobe.png'][next++]],
    }),
  }
}

describe('필수 4: 상품 사진과 저장', () => {
  test('정답을 변환 결과로 넣으면 가구 3개가 이름·크기·가격대로 추가된다', async () => {
    const { api } = service()
    for (let i = 0; i < 3; i++) await api.addProduct(await api.readProduct(image))
    const added = (await api.catalog()).slice(20)
    expect(added.map(({ name, category, width, depth, height, price }) => ({ name, category, width, depth, height, price }))).toEqual(
      ['sofa.png', 'crib.png', 'wardrobe.png'].map((k) => expected[k]),
    )
    expect(new Set(added.map((c) => c.id)).size).toBe(3)
    expect(catalog()).toHaveLength(20) // data/catalog.json은 그대로
  })

  test('확인창에서 고친 값으로 추가되고, 크기가 빈 상품은 추가되지 않는다', async () => {
    const { api } = service(undefined, { name: '의자', category: 'chair', width: 50, depth: null, height: 80, price: null })
    const draft = await api.readProduct(image)
    expect(draft).toMatchObject({ depth: null, price: null })
    await expect(api.addProduct(draft)).rejects.toThrow('직접 입력')
    await expect(api.addProduct({ ...draft, depth: 0 })).rejects.toThrow('직접 입력')
    expect(await api.catalog()).toHaveLength(20)
    expect(await api.addProduct({ ...draft, depth: 55, name: '고친 의자' })).toMatchObject({ name: '고친 의자', depth: 55, price: 0 })
  })

  test('서버를 다시 켜도 추가한 가구와 배치의 x, y, 회전이 같다', async () => {
    const first = service()
    const item = await first.api.addProduct(await first.api.readProduct(image))
    const layout: Layout = {
      plan: 'example',
      items: [
        { id: 'a', catalogId: item.id, x: 432.5, y: 600, rotation: 270 },
        { id: 'b', catalogId: 'desk', x: 80, y: 45, rotation: 180 },
      ],
    }
    await first.api.saveLayout('example', layout)
    const second = service(first.storageDir)
    expect((await second.api.getPlan('example')).layout).toEqual(layout)
    expect((await second.api.catalog()).at(-1)).toEqual(item)
  })

  test('예시 배치는 원본 예시 도면 위에 읽어 온다', async () => {
    const { api } = service()
    expect((await api.getSample('sample-02')).layout).toEqual(readJson('samples/sample-02.json'))
    await expect(api.getSample('../x')).rejects.toThrow()
  })
})
