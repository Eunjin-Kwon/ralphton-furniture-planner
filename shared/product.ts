// 상품 사진에서 읽은 값(초안)과, 확인창을 거쳐 가구 목록에 추가하는 규칙
import type { CatalogItem, FurnitureCategory } from './types.ts'

export const CATEGORY_LABELS: Record<FurnitureCategory, string> = {
  sofa: '소파', bed: '침대', crib: '아기 침대', wardrobe: '옷장', dresser: '서랍장', desk: '책상', chair: '의자',
  shelf: '책장', table: '식탁·테이블', 'tv-stand': 'TV 거실장', fridge: '냉장고', washer: '세탁기', rug: '러그',
  plant: '화분', lamp: '조명', 'changing-table': '기저귀 갈이대', generic: '기타',
}

const COLORS: Partial<Record<FurnitureCategory, string>> = {
  sofa: '#8b6b53', bed: '#d8cbb6', crib: '#f2d7c9', wardrobe: '#d9d6cd', dresser: '#c9a57a', desk: '#d9cbb3',
  chair: '#5b5d61', shelf: '#b98f62', table: '#a67c52', 'tv-stand': '#d8d4cc', fridge: '#c3c8ce', washer: '#dde0e3',
  rug: '#c9bba7', plant: '#4f7d4a', lamp: '#d9c89f', 'changing-table': '#ecd8c8', generic: '#a9b4c2',
}

export interface ProductDraft {
  name: string
  category: FurnitureCategory
  width: number | null
  depth: number | null
  height: number | null
  price: number | null
}

/** Claude 답을 초안으로 정리한다. 못 읽은 크기와 가격은 null */
export function toDraft(input: unknown): ProductDraft {
  if (typeof input !== 'object' || input === null) throw new Error('상품 정보를 읽지 못했습니다')
  const o = input as Record<string, unknown>
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
  const category = typeof o.category === 'string' && Object.hasOwn(CATEGORY_LABELS, o.category) ? (o.category as FurnitureCategory) : 'generic'
  return {
    name: typeof o.name === 'string' ? o.name.trim() : '',
    category,
    width: n(o.width),
    depth: n(o.depth),
    height: n(o.height),
    price: typeof o.price === 'number' && Number.isFinite(o.price) && o.price >= 0 ? o.price : null,
  }
}

/** 확인창에서 확정한 값으로 가구 한 종류를 만든다. 이름이나 크기가 비면 거절 */
export function createProductItem(input: unknown, id: string): CatalogItem {
  const d = toDraft(input)
  if (!d.name) throw new Error('이름을 입력해 주세요')
  if (d.width === null || d.depth === null || d.height === null) throw new Error('폭·깊이·높이는 0보다 큰 값을 직접 입력해야 합니다')
  return { id, name: d.name, category: d.category, width: d.width, depth: d.depth, height: d.height, price: d.price ?? 0, color: COLORS[d.category]! }
}
