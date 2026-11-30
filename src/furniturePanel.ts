// 컨트롤 패널의 가구 부분: 가구 목록, 상품 사진 업로드(확인창), 예시 배치 열기
import { addToRoom } from '../shared/layout.ts'
import { CATEGORY_LABELS, createProductItem, type ProductDraft } from '../shared/product.ts'
import type { CatalogItem } from '../shared/types.ts'
import { api, readImage, type ImageUpload } from './api.ts'
import { $, esc, paint } from './dom.ts'
import type { State, Store } from './store.ts'

type Job = { status: 'idle' } | { status: 'running'; since: number } | { status: 'error'; message: string }

export function createFurniturePanel(root: HTMLElement, store: Store, say: (text: string) => void) {
  root.innerHTML = `
    <section><h2>가구 추가</h2>
      <p class="muted" id="target-room"></p>
      <ul id="catalog" class="catalog"></ul>
      <label class="file">상품 사진 올리기<input id="product-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label>
      <div id="product-job"></div>
    </section>
    <section><h2>예시 배치</h2><div id="samples"></div></section>
    <dialog id="product-dialog"></dialog>`
  const dialog = $<HTMLDialogElement>('#product-dialog', root)
  let job: Job = { status: 'idle' }
  let lastImage: ImageUpload | null = null

  const place = (spec: CatalogItem) => {
    const s = store.get()
    if (!s.plan) return
    const item = addToRoom(s.plan, s.items, spec, s.selectedRoomId)
    store.setItems([...s.items, item])
    store.set({ selectedId: item.id, anchor: null })
  }

  // ---- 상품 사진 ----
  const read = async (image: ImageUpload) => {
    if (job.status === 'running') return
    lastImage = image
    job = { status: 'running', since: Date.now() }
    render(store.get())
    const tick = setInterval(() => render(store.get()), 1000)
    try {
      openDialog(await api.readProduct(image))
      job = { status: 'idle' }
    } catch (e) {
      job = { status: 'error', message: (e as Error).message }
    } finally {
      clearInterval(tick)
      render(store.get())
    }
  }

  function openDialog(draft: ProductDraft) {
    const field = (name: keyof ProductDraft, label: string, type = 'number') =>
      `<label>${label}<input name="${name}" type="${type}" ${type === 'number' ? 'min="0" step="any"' : ''} value="${esc(draft[name] ?? '')}"></label>`
    dialog.innerHTML = `<form method="dialog" novalidate><h2>읽은 상품 정보를 확인해 주세요</h2>
      ${field('name', '이름', 'text')}
      <label>종류<select name="category">${Object.entries(CATEGORY_LABELS)
        .map(([k, v]) => `<option value="${k}" ${k === draft.category ? 'selected' : ''}>${v}</option>`)
        .join('')}</select></label>
      ${field('width', '폭(cm)')}${field('depth', '깊이(cm)')}${field('height', '높이(cm)')}${field('price', '가격(원)')}
      <p class="muted">비어 있는 크기는 직접 입력해야 추가할 수 있어요. 가격이 없으면 0원이에요.</p>
      <p class="error" id="product-error"></p>
      <div class="row"><button type="submit">추가</button><button type="button" class="ghost" data-action="cancel">취소</button></div></form>`
    dialog.showModal()
  }

  dialog.addEventListener('submit', async (e) => {
    e.preventDefault()
    const data = new FormData(e.target as HTMLFormElement)
    const number = (k: string) => (String(data.get(k)).trim() === '' ? null : Number(data.get(k)))
    const draft = {
      name: String(data.get('name')), category: String(data.get('category')) as ProductDraft['category'],
      width: number('width'), depth: number('depth'), height: number('height'), price: number('price'),
    }
    const button = $<HTMLButtonElement>('button[type="submit"]', dialog)
    try {
      createProductItem(draft, 'check') // 보내기 전에 같은 규칙으로 검사
      button.disabled = true
      const item = await api.addProduct(draft)
      store.set({ catalog: await api.catalog() })
      place(item)
      dialog.close()
      say(`'${item.name}'을(를) 가구 목록에 추가하고 놓았어요.`)
    } catch (error) {
      button.disabled = false
      $('#product-error', dialog).textContent = (error as Error).message
    }
  })

  // ---- 예시 배치 ----
  const openSample = async (name: string) => {
    await store.flush()
    store.openSample(name, await api.sample(name))
  }

  root.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-action]')
    const action = el?.dataset.action
    if (action === 'add') {
      const spec = store.get().catalog.find((c) => c.id === el!.dataset.id)
      if (spec) place(spec)
    }
    if (action === 'sample') openSample(el!.dataset.id!).catch((err: Error) => say(err.message))
    if (action === 'close-sample') store.closeSample()
    if (action === 'cancel') dialog.close()
    if (action === 'retry-product' && lastImage) read(lastImage)
  })
  root.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement
    if (input.id !== 'product-file' || !input.files?.[0]) return
    const file = input.files[0]
    input.value = ''
    readImage(file).then(read).catch((err: Error) => say(err.message))
  })

  function render(s: State) {
    const room = s.plan?.rooms.find((r) => r.id === s.selectedRoomId)
    paint($('#target-room', root), room ? `놓을 방: <b>${esc(room.name)}</b>` : '놓을 방: 가장 넓은 방 (2D에서 방을 클릭해 바꿀 수 있어요)')
    paint(
      $('#catalog', root),
      s.catalog
        .map((c) => `<li><i style="background:${esc(c.color)}"></i><span>${esc(c.name)}<small>${c.width}×${c.depth}×${c.height}</small></span><button class="ghost" data-action="add" data-id="${esc(c.id)}">추가</button></li>`)
        .join(''),
    )
    $<HTMLInputElement>('#product-file', root).disabled = !s.loggedIn || job.status === 'running' || !!s.preview
    paint(
      $('#product-job', root),
      job.status === 'running'
        ? `<p class="progress"><span class="spinner"></span>상품 사진을 읽는 중… ${Math.floor((Date.now() - job.since) / 1000)}초</p>`
        : job.status === 'error'
          ? `<p class="error">읽기 실패: ${esc(job.message)}</p><button data-action="retry-product" ${s.loggedIn ? '' : 'disabled'}>다시 시도</button>`
          : '',
    )
    paint(
      $('#samples', root),
      `${[1, 2, 3].map((i) => `<button class="${s.preview === `sample-0${i}` ? '' : 'ghost'}" data-action="sample" data-id="sample-0${i}">예시 ${i}</button>`).join(' ')}
       ${s.preview ? '<p class="preview-note">예시를 보는 중이에요. 변경은 저장되지 않아요.</p><button data-action="close-sample">내 배치로 돌아가기</button>' : ''}`,
    )
  }
  store.subscribe(render)
}
