// 가구에 두를 테두리 색과 툴팁 문장. 2D와 3D가 같이 쓴다.
import type { State } from './store.ts'

export type Marks = Map<string, { level: 'violation' | 'warning'; color: string; lines: string[] }>

export function marksOf(_state: State): Marks {
  return new Map()
}
