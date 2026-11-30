// 2D와 3D가 같이 쓰는 hover 툴팁
const el = document.createElement('div')
el.className = 'tooltip'
el.hidden = true

export function showTooltip(lines: string[], x: number, y: number) {
  if (!el.isConnected) document.body.append(el)
  el.replaceChildren(
    ...lines.map((line) => {
      const div = document.createElement('div')
      div.textContent = line
      return div
    }),
  )
  el.hidden = false
  // 화면 밖으로 나가지 않게 위치를 조정한다
  el.style.left = `${Math.min(x + 14, window.innerWidth - el.offsetWidth - 8)}px`
  el.style.top = `${Math.min(y + 14, window.innerHeight - el.offsetHeight - 8)}px`
}

export function hideTooltip() {
  el.hidden = true
}
