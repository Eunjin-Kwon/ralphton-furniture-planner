// 화면에 넣는 글자는 반드시 이 함수로 감싼다(Claude가 읽은 이름 등에 태그가 섞여도 실행되지 않게)
export const esc = (v: unknown) =>
  String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export const $ = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document) => root.querySelector<T>(selector)!

/** 내용이 바뀐 때만 다시 그린다(입력 중인 칸이 깜빡이거나 포커스를 잃지 않게) */
export function paint(el: Element, html: string) {
  const target = el as Element & { painted?: string }
  if (target.painted === html) return
  target.painted = html
  el.innerHTML = html
}
