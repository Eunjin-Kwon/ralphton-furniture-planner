// 말로 가구 배치: Claude의 답(할 일 목록)을 검사해 적용한다. 규칙 검사는 앱이 직접 한다.
import { addToRoom } from './layout.ts'
import { checkRules, RULE_TEXT } from './rules.ts'
import type { CatalogItem, LayoutItem, Plan } from './types.ts'

type Rotation = LayoutItem['rotation']
export type Op =
  | { op: 'add'; catalogId: string; x: number; y: number; rotation: Rotation }
  | { op: 'move'; id: string; x: number; y: number; rotation: Rotation }
  | { op: 'remove'; id: string }

export interface ChatInput {
  plan: Plan
  items: LayoutItem[]
  catalog: CatalogItem[]
  message: string
}
export interface ChatResult {
  reply: string
  ops: Op[]
  /** 위반이 남아 적용하지 않은 것 */
  dropped: string[]
}

const MAX_TRIES = 3

/** 형식이 틀리거나 없는 가구를 가리키는 일은 버린다 */
export function parseReply(raw: unknown, items: LayoutItem[], catalog: CatalogItem[]): { reply: string; ops: Op[] } {
  const o = (raw ?? {}) as { reply?: unknown; ops?: unknown }
  const list = Array.isArray(o.ops) ? o.ops.slice(0, 30) : []
  const ops = list.flatMap((v: any): Op[] => {
    if (v?.op === 'remove') return items.some((i) => i.id === v.id) ? [{ op: 'remove', id: v.id }] : []
    const rotation = ([0, 90, 180, 270].includes(v?.rotation) ? v.rotation : 0) as Rotation
    if (!Number.isFinite(v?.x) || !Number.isFinite(v?.y)) return []
    if (v.op === 'add' && catalog.some((c) => c.id === v.catalogId)) return [{ op: 'add', catalogId: v.catalogId, x: v.x, y: v.y, rotation }]
    if (v.op === 'move' && items.some((i) => i.id === v.id)) return [{ op: 'move', id: v.id, x: v.x, y: v.y, rotation }]
    return []
  })
  return { reply: typeof o.reply === 'string' ? o.reply.slice(0, 1000) : '', ops }
}

/** 할 일 목록을 배치에 적용한다. changed[i]는 i번째 일이 만든(옮긴) 가구 id */
function run(items: LayoutItem[], ops: Op[], catalog: CatalogItem[]) {
  let next = [...items]
  const changed: (string | null)[] = ops.map((op) => {
    if (op.op === 'remove') {
      next = next.filter((i) => i.id !== op.id)
      return null
    }
    if (op.op === 'move') {
      next = next.map((i) => (i.id === op.id ? { ...i, x: op.x, y: op.y, rotation: op.rotation } : i))
      return op.id
    }
    const spec = catalog.find((c) => c.id === op.catalogId)!
    // id는 직접 놓을 때와 같은 방식으로 만든다
    const n = (() => {
      let k = 1
      while (next.some((i) => i.id === `${spec.id}-${k}`)) k++
      return k
    })()
    const item = { id: `${spec.id}-${n}`, catalogId: spec.id, x: op.x, y: op.y, rotation: op.rotation }
    next.push(item)
    return item.id
  })
  return { items: next, changed }
}

export const applyOps = (items: LayoutItem[], ops: Op[], catalog: CatalogItem[]) => run(items, ops, catalog).items

/** 이번에 바꾼 가구가 걸린 위반(R1~R5)을 문장으로 */
function problems(input: ChatInput, ops: Op[]) {
  const { items, changed } = run(input.items, ops, input.catalog)
  const found = checkRules(input.plan, items, input.catalog).filter((v) => v.level === 'violation')
  const byOp = new Map<number, string[]>()
  changed.forEach((id, index) => {
    for (const v of found) {
      if (id && v.items.includes(id)) byOp.set(index, [...(byOp.get(index) ?? []), `${v.rule}: ${RULE_TEXT[v.rule]} (${v.items.join(', ')})`])
    }
  })
  return byOp
}

function buildPrompt({ plan, items, catalog, message }: ChatInput) {
  return `사용자의 요청대로 가구를 배치해라.

좌표: 단위 cm, x는 오른쪽, y는 아래. 가구의 x,y는 바닥 직사각형의 중심. rotation 0/90/180/270(시계 방향), 정면은 0=아래, 90=왼쪽, 180=위, 270=오른쪽.
바닥 크기: rotation 0/180이면 가로 width, 세로 depth. 90/270이면 반대.
지켜야 할 규칙:
- R1 가구끼리 겹치지 않는다(높이 2cm 이하 러그는 예외)
- R2 가구 전체가 한 방의 polygon 안에 있다
- R3 문 여닫이 자리(경첩에서 문 폭 반지름의 사분원)를 비운다. 문 중심은 벽의 a에서 t만큼 간 점이다
- R4 wardrobe, dresser, fridge, washer 정면 앞 60cm를 비운다
- R5 crib은 창문 앞 60cm에 두지 않는다
- 되도록: 높이 90cm 넘는 가구는 창문 앞 30cm를 피하고, bed는 긴 옆면 한쪽에 60cm를 비운다
- 가구는 벽에서 몇 cm 여유를 두고 놓는다

도면: ${JSON.stringify({ rooms: plan.rooms, walls: plan.walls, openings: plan.openings })}
가구 목록: ${JSON.stringify(catalog.map(({ id, name, category, width, depth, height }) => ({ id, name, category, width, depth, height })))}
현재 배치: ${JSON.stringify(items)}

답은 JSON 객체 하나: {"reply": "사용자에게 할 짧은 한국어 설명", "ops": [{"op":"add","catalogId":"...","x":0,"y":0,"rotation":0}, {"op":"move","id":"...","x":0,"y":0,"rotation":0}, {"op":"remove","id":"..."}]}
배치를 바꿀 필요가 없는 질문이면 ops는 빈 배열이다. 요청하지 않은 가구는 옮기거나 지우지 않는다.

사용자 요청: ${message}`
}

/** Claude에게 묻고, 위반이 있으면 이유를 돌려줘 다시 묻는다. 끝까지 남는 위반 가구는 뺀다 */
export async function arrangeByChat(input: ChatInput, ask: (prompt: string) => Promise<unknown>): Promise<ChatResult> {
  const base = buildPrompt(input)
  let prompt = base
  let answer = { reply: '', ops: [] as Op[] }
  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    answer = parseReply(await ask(prompt), input.items, input.catalog)
    const bad = problems(input, answer.ops)
    if (bad.size === 0) return { ...answer, dropped: [] }
    const why = [...bad].map(([i, lines]) => `- ${JSON.stringify(answer.ops[i])} → ${lines.join(' / ')}`).join('\n')
    prompt = `${base}\n\n직전 답: ${JSON.stringify(answer.ops)}\n아래가 규칙을 어겼다. 고쳐서 전체 ops를 다시 답해라.\n${why}`
  }
  let ops = answer.ops
  const dropped: string[] = []
  // 빼고 나면 다른 가구의 상황이 달라지므로 위반이 없어질 때까지 하나씩 뺀다
  for (let bad = problems(input, ops); bad.size > 0; bad = problems(input, ops)) {
    const index = Math.max(...bad.keys())
    const op = ops[index]
    const id = op.op === 'add' ? op.catalogId : input.items.find((i) => i.id === op.id)?.catalogId
    dropped.push(`${input.catalog.find((c) => c.id === id)?.name ?? id}: ${bad.get(index)![0]}`)
    ops = ops.filter((_, i) => i !== index)
  }
  return { reply: answer.reply, ops, dropped }
}
