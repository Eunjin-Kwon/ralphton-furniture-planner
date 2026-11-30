// 오른쪽 3D 화면. 상태를 읽어 그리기만 하고, 3D에서는 가구를 옮기지 않는다(보기와 클릭).
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { largestRoom, roomCenter } from '../shared/layout.ts'
import { roomArea } from '../shared/plan.ts'
import { findDecorSpot, type DecorSpot } from '../shared/decorSpot.ts'
import { $ } from './dom.ts'
import { createDecoration, floatNote, toggleCarol } from './christmas.ts'
import { marksOf } from './marks.ts'
import { buildModel, walkStep, wallpaperPanels, type Box } from './model3d.ts'
import type { State, Store } from './store.ts'
import { hideTooltip, showTooltip } from './tooltip.ts'

const CLICK_SLOP = 4 // 이보다 많이 움직이면 클릭이 아니라 드래그

export interface Walker {
  x: number
  y: number
  yaw: number
}

export function createView3d(root: HTMLElement, store: Store, onWalk: (walker: Walker | null) => void = () => {}) {
  root.innerHTML = `<div class="view-title">3D 시뮬레이터</div>
    <div class="view-buttons"><button class="ghost" data-view="carol">🎄 캐럴</button><button class="ghost" data-view="person" aria-pressed="false">🚶 사람 시점</button><button class="ghost" data-view="night" aria-pressed="false">🌙 밤</button><button class="ghost" data-view="home">↺ 시점 초기화</button></div>
    <div class="view-help">왼쪽/가운데 드래그: 회전 · 오른쪽 또는 Shift+드래그: 이동 · 휠: 줌</div>`
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true })
  } catch {
    root.insertAdjacentHTML('beforeend', '<p class="error view-error">이 브라우저에서는 3D를 그릴 수 없어요(WebGL).</p>')
    return
  }
  renderer.setPixelRatio(window.devicePixelRatio)
  root.prepend(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#eef2f8')
  const sky = new THREE.HemisphereLight('#ffffff', '#8d8576', 2.2)
  scene.add(sky)
  const sun = new THREE.DirectionalLight('#ffffff', 1.2)
  sun.position.set(400, 900, 600)
  scene.add(sun)

  const camera = new THREE.PerspectiveCamera(45, 1, 10, 100000)
  const controls = new OrbitControls(camera, renderer.domElement)
  // Blender처럼: 왼쪽·가운데 드래그 회전, 오른쪽 드래그 이동(Shift+드래그 이동은 기본 지원)
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN }
  controls.maxPolarAngle = Math.PI / 2 - 0.02

  const house = new THREE.Group()
  const furniture = new THREE.Group()
  const lamps = new THREE.Group() // 밤에 켜는 실내등
  scene.add(house, furniture, lamps)
  const xmas = new THREE.Group() // 크리스마스 장식
  scene.add(xmas)
  let night = false
  let glass: THREE.MeshLambertMaterial[] = []

  /** 낮과 밤: 하늘, 햇빛, 실내등, 창문 색을 바꾼다 */
  function applyLight() {
    scene.background = new THREE.Color(night ? '#0e1530' : '#eef2f8')
    sky.color.set(night ? '#6477b8' : '#ffffff')
    sky.groundColor.set(night ? '#1a1830' : '#8d8576')
    sky.intensity = night ? 0.75 : 2.2
    sun.color.set(night ? '#8ea6ff' : '#ffffff') // 밤에는 달빛
    sun.intensity = night ? 0.25 : 1.2
    lamps.visible = night
    for (const top of ceiling.children) ((top as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(night ? '#2a2733' : '#f6f4ef')
    for (const m of glass) {
      m.color.set(night ? '#1d2b63' : '#6fb3e8')
      m.opacity = night ? 0.7 : 0.4
    }
  }

  let center = new THREE.Vector3()
  let radius = 500
  let wallViews: { meshes: THREE.Mesh[]; horizontal: boolean; at: number }[] = []

  const clear = (group: THREE.Group) => {
    group.traverse((o) => {
      const mesh = o as THREE.Mesh
      mesh.geometry?.dispose()
      if (mesh.material) [mesh.material].flat().forEach((m) => m.dispose())
    })
    group.clear()
  }
  const boxMesh = (b: Box, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), material)
    mesh.position.set(b.x, b.y, b.z)
    return mesh
  }

  /** 카메라와 집 가운데가 벽을 사이에 두고 있으면 그 벽은 반투명 */
  function draw() {
    for (const wall of wallViews) {
      const eye = wall.horizontal ? camera.position.z : camera.position.x
      const mid = wall.horizontal ? center.z : center.x
      const near = !person && (eye - wall.at) * (mid - wall.at) < 0
      for (const mesh of wall.meshes) {
        const m = mesh.material as THREE.MeshLambertMaterial
        m.opacity = near ? 0.22 : 1
        m.depthWrite = !near
      }
    }
    renderer.render(scene, camera)
  }
  controls.addEventListener('change', draw)
  // 손을 떼면 서서히 멈추고, 회전·이동·줌을 느리게 한다
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.rotateSpeed = 0.55
  controls.panSpeed = 0.6
  controls.zoomSpeed = 0.5

  // ---- 사람 시점 ----
  const EYE = 160 // 눈높이(cm)
  let person = false
  let yaw = 0
  let pitch = 0
  let walls: ReturnType<typeof buildModel>['walls'] = []
  const ceiling = new THREE.Group()
  ceiling.visible = false
  scene.add(ceiling)
  const held = new Set<string>()

  // 목표값을 정해 두고, 화면은 매 프레임 조금씩 따라간다
  let aimYaw = 0
  let aimPitch = 0
  const speed = { forward: 0, right: 0 }
  let glide = 0 // 휠로 밀어 둔, 아직 걷지 않은 거리

  function look() {
    camera.rotation.set(pitch, yaw, 0, 'YXZ')
    onWalk({ x: camera.position.x, y: camera.position.z, yaw })
    draw()
  }
  /** 보는 방향 기준으로 앞(forward)·오른쪽(right)으로 걷는다 */
  function walk(forward: number, right: number) {
    const dx = -Math.sin(yaw) * forward + Math.cos(yaw) * right
    const dz = -Math.cos(yaw) * forward - Math.sin(yaw) * right
    const next = walkStep(walls, camera.position, dx, dz)
    camera.position.set(next.x, EYE, next.z)
  }
  function setPerson(on: boolean) {
    person = on
    held.clear()
    speed.forward = speed.right = glide = 0
    if (!on) onWalk(null)
    controls.enabled = !on
    ceiling.visible = on
    camera.fov = on ? 72 : 45
    camera.near = on ? 4 : 10
    camera.updateProjectionMatrix()
    const button = $<HTMLButtonElement>('[data-view="person"]', root)
    button.textContent = on ? '🏠 공간 보기' : '🚶 사람 시점'
    button.setAttribute('aria-pressed', String(on))
    $('.view-help', root).textContent = on
      ? '드래그: 둘러보기 · W A S D / 방향키 / 휠: 걷기'
      : '왼쪽/가운데 드래그: 회전 · 오른쪽 또는 Shift+드래그: 이동 · 휠: 줌'
  }
  function enterPerson() {
    const s = store.get()
    if (!s.plan) return
    fit()
    setPerson(true)
    const room = s.plan.rooms.find((r) => r.id === s.selectedRoomId) ?? largestRoom(s.plan)
    const c = roomCenter(room)
    camera.position.set(c.x, EYE, c.y)
    yaw = aimYaw = 0 // 2D의 위쪽을 바라본다
    pitch = aimPitch = -0.08
    look()
  }

  const MOVES: Record<string, [number, number]> = {
    KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0],
    KeyA: [0, -1], ArrowLeft: [0, -1], KeyD: [0, 1], ArrowRight: [0, 1],
  }
  const WALK_SPEED = 150 // 초당 cm
  let before = performance.now()
  /** 매 프레임: 둘러보기 시점은 감속을 이어 가고, 사람 시점은 목표를 부드럽게 따라간다 */
  function frame(now: number) {
    requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - before) / 1000)
    before = now
    if (!person) {
      controls.update()
      return
    }
    let forward = 0
    let right = 0
    for (const code of held) {
      forward += MOVES[code][0]
      right += MOVES[code][1]
    }
    const ease = 1 - Math.exp(-dt * 7)
    speed.forward += (Math.sign(forward) * WALK_SPEED - speed.forward) * ease
    speed.right += (Math.sign(right) * WALK_SPEED - speed.right) * ease
    const pushed = glide * ease
    glide -= pushed
    const turn = 1 - Math.exp(-dt * 14)
    const turning = Math.abs(aimYaw - yaw) + Math.abs(aimPitch - pitch) > 0.0005
    const moving = Math.abs(speed.forward) + Math.abs(speed.right) > 1 || Math.abs(pushed) > 0.05
    if (!turning && !moving) return
    yaw += (aimYaw - yaw) * turn
    pitch += (aimPitch - pitch) * turn
    if (moving) walk(speed.forward * dt + pushed, speed.right * dt)
    look()
  }
  requestAnimationFrame(frame)
  window.addEventListener('keydown', (e) => {
    const typing = e.target instanceof Element && e.target.closest('input, select, textarea, dialog')
    if (!person || typing || e.metaKey || e.ctrlKey || e.altKey || !MOVES[e.code]) return
    e.preventDefault()
    held.add(e.code)
  })
  window.addEventListener('keyup', (e) => held.delete(e.code))
  window.addEventListener('blur', () => held.clear())
  renderer.domElement.addEventListener(
    'wheel',
    (e) => {
      if (!person) return
      e.preventDefault()
      // 휠 한 번의 크기에 비례하되 한꺼번에 멀리 가지 않게 제한한다
      glide = Math.max(-120, Math.min(120, glide - e.deltaY * 0.25))
    },
    { passive: false },
  )

  /** 화면 칸 크기에 렌더러와 카메라 비율을 맞춘다 */
  function fit() {
    const { clientWidth: w, clientHeight: h } = root
    if (!w || !h) return
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  // 사용자가 시점을 만지기 전에는 칸 크기가 바뀌면 시점을 다시 맞춘다
  let touched = false
  controls.addEventListener('start', () => (touched = true))

  /** 비스듬히 위에서 내려다보는 처음 시점으로 되돌린다 */
  function resetView() {
    if (person) setPerson(false)
    fit()
    touched = false
    const distance = radius / Math.tan((camera.fov * Math.PI) / 360) / Math.min(1, camera.aspect)
    controls.target.copy(center)
    camera.position.set(center.x, distance * 0.98, center.z + distance * 0.7)
    // 남아 있는 감속 움직임을 지운 뒤 시점을 고정한다
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = true
    draw()
  }

  function buildHouse(s: State) {
    clear(house)
    const plan = s.plan!
    const model = buildModel(plan, [], s.catalog)
    glass = []
    lamps.clear()
    walls = model.walls
    clear(ceiling)
    for (const room of plan.rooms) {
      const shape = new THREE.Shape(room.polygon.map((p) => new THREE.Vector2(p.x, p.y)))
      const top = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: night ? '#2a2733' : '#f6f4ef', side: THREE.DoubleSide }))
      top.position.y = plan.ceilingHeight
      ceiling.add(top)
    }
    // 방마다 천장 가까이에 따뜻한 등과 전구를 하나씩 둔다
    for (const room of plan.rooms) {
      const c = roomCenter(room)
      // decay 0: 거리에 따라 급히 어두워지지 않고, distance까지만 부드럽게 비춘다(단위가 cm라서)
      const light = new THREE.PointLight('#ffbf6e', 1.6, Math.max(420, Math.sqrt(roomArea(room)) * 1.5), 0)
      light.position.set(c.x, plan.ceilingHeight - 35, c.y)
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffe2ad' }))
      bulb.position.copy(light.position)
      lamps.add(light, bulb)
    }
    for (const room of plan.rooms) {
      const shape = new THREE.Shape(room.polygon.map((p) => new THREE.Vector2(p.x, p.y)))
      const geometry = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2)
      const wet = /욕실|화장실|발코니|베란다|다용도/.test(room.name)
      const color = s.finishes[room.id]?.floor ?? (wet ? '#d5e0e8' : '#e8d9bd')
      house.add(new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide })))
    }
    wallViews = model.walls.map((wall) => {
      const meshes = wall.boxes.map((b) => {
        const mesh = boxMesh(b, new THREE.MeshLambertMaterial({ color: '#f4f2ee', transparent: true }))
        mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: '#8c8f94', transparent: true, opacity: 0.6 })))
        house.add(mesh)
        return mesh
      })
      return { meshes, horizontal: wall.horizontal, at: wall.horizontal ? wall.a.y : wall.a.x }
    })
    // 벽지는 그 벽과 함께 반투명해지도록 같은 묶음에 넣는다
    for (const panel of wallpaperPanels(plan, model.walls, s.finishes)) {
      const mesh = boxMesh(panel.box, new THREE.MeshLambertMaterial({ color: panel.color, transparent: true }))
      house.add(mesh)
      wallViews[model.walls.findIndex((w) => w.id === panel.wallId)].meshes.push(mesh)
    }
    // 창문 유리와 미닫이문 판. 문과 통로는 뚫린 채로 둔다
    for (const o of model.openings) {
      if (o.type !== 'window' && o.type !== 'sliding-door') continue
      const width = o.type === 'window' ? o.width : o.width * 0.55
      const shift = o.type === 'window' ? 0 : -o.width * 0.225
      const thin = 3
      const material = new THREE.MeshLambertMaterial({ color: o.type === 'window' ? '#6fb3e8' : '#b08d68', transparent: true, opacity: o.type === 'window' ? 0.4 : 0.75, depthWrite: false })
      if (o.type === 'window') glass.push(material)
      house.add(
        boxMesh(
          {
            x: o.x + (o.horizontal ? shift : 0), z: o.z + (o.horizontal ? 0 : shift), y: o.bottom + o.height / 2, h: o.height,
            w: o.horizontal ? width : thin, d: o.horizontal ? thin : width,
          },
          material,
        ),
      )
    }
    const box = new THREE.Box3()
    for (const w of plan.walls) {
      box.expandByPoint(new THREE.Vector3(w.a.x, 0, w.a.y))
      box.expandByPoint(new THREE.Vector3(w.b.x, 0, w.b.y))
    }
    box.getCenter(center)
    const size = box.getSize(new THREE.Vector3())
    radius = Math.max(size.x, size.z) * 0.55
    applyLight()
  }

  let spot: DecorSpot | null = null
  function buildFurniture(s: State) {
    // 가구가 트리 자리에 오면 빈자리로 옮긴다
    spot = findDecorSpot(s.plan!, s.items, s.catalog, spot)
    clear(xmas)
    if (spot) xmas.add(createDecoration(spot))
    clear(furniture)
    const marks = marksOf(s)
    for (const f of buildModel(s.plan!, s.items, s.catalog).furniture) {
      const { width, depth, height, color } = f.spec
      const group = new THREE.Group()
      group.position.set(f.x, 0, f.z)
      group.rotation.y = f.rotationY
      group.userData.itemId = f.id
      const body = boxMesh({ x: 0, y: height / 2, z: 0, w: width, h: height, d: depth }, new THREE.MeshLambertMaterial({ color }))
      body.add(new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry), new THREE.LineBasicMaterial({ color: s.selectedId === f.id ? '#1f6feb' : '#4a4a4a' })))
      // 정면 표시 띠
      const front = boxMesh({ x: 0, y: height * 0.75, z: depth / 2 + 0.6, w: width * 0.7, h: Math.max(1, height * 0.05), d: 1 }, new THREE.MeshLambertMaterial({ color: '#33312e' }))
      group.add(body, front)
      const mark = marks.get(f.id)
      const outline = mark?.color ?? (s.selectedId === f.id ? '#1f6feb' : null)
      if (outline) {
        // 선은 굵기를 못 바꾸므로 모서리마다 얇은 막대를 둘러 테두리를 만든다
        const material = new THREE.MeshBasicMaterial({ color: outline })
        const t = 4
        for (const y of [0, height]) {
          for (const z of [-depth / 2, depth / 2]) group.add(boxMesh({ x: 0, y, z, w: width + t, h: t, d: t }, material.clone()))
          for (const x of [-width / 2, width / 2]) group.add(boxMesh({ x, y, z: 0, w: t, h: t, d: depth + t }, material.clone()))
        }
        for (const x of [-width / 2, width / 2]) {
          for (const z of [-depth / 2, depth / 2]) group.add(boxMesh({ x, y: height / 2, z, w: t, h: height, d: t }, material.clone()))
        }
        material.dispose()
      }
      furniture.add(group)
    }
  }

  // ---- 마우스: 가구 hover와 클릭 ----
  const ray = new THREE.Raycaster()
  const pick = (e: PointerEvent): string | null => {
    const r = renderer.domElement.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera)
    // 벽은 통과시켜, 벽 뒤에 보이는 가구도 고를 수 있게 한다
    let node: THREE.Object3D | null = ray.intersectObjects(furniture.children, true)[0]?.object ?? null
    while (node && !node.userData.itemId) node = node.parent
    return node?.userData.itemId ?? null
  }
  const onBell = (e: PointerEvent) => {
    const r = renderer.domElement.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera)
    return !!ray.intersectObjects(xmas.children, true)[0]?.object.userData.bell
  }
  /** 캐럴을 켜고 끈다. 음표는 누른 자리(없으면 3D 아래 가운데)에서 날아오른다 */
  function carol(x?: number, y?: number) {
    const r = root.getBoundingClientRect()
    toggleCarol(
      () => floatNote(x ?? r.x + r.width / 2, y ?? r.y + r.height * 0.7),
      (playing) => ($('[data-view="carol"]', root).textContent = playing ? '⏹ 캐럴 끄기' : '🎄 캐럴'),
    )
  }
  let down: { x: number; y: number; moved: boolean } | null = null
  const canvas = renderer.domElement
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, moved: false }
    if (person) canvas.setPointerCapture(e.pointerId)
    hideTooltip()
  })
  canvas.addEventListener('pointermove', (e) => {
    if (down) {
      if (person && down.moved) {
        aimYaw += e.movementX * 0.0032
        aimPitch = Math.max(-1.2, Math.min(1.2, aimPitch + e.movementY * 0.0032))
      }
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_SLOP) down.moved = true
      return
    }
    const id = pick(e)
    canvas.style.cursor = id || onBell(e) ? 'pointer' : 'grab'
    const mark = id ? marksOf(store.get()).get(id) : undefined
    if (mark) showTooltip(mark.lines, e.clientX, e.clientY)
    else hideTooltip()
  })
  canvas.addEventListener('pointerleave', hideTooltip)
  // OrbitControls가 pointerup을 가로채도 받도록 window에서 듣는다
  window.addEventListener('pointerup', (e) => {
    const start = down
    down = null
    if (!start || start.moved || e.button !== 0 || e.target !== canvas) return
    if (onBell(e)) {
      for (let i = 0; i < 4; i++) setTimeout(() => floatNote(e.clientX, e.clientY), i * 120)
      return carol(e.clientX, e.clientY)
    }
    const id = pick(e)
    store.set({ selectedId: id, anchor: id ? { x: e.clientX, y: e.clientY } : null })
  })

  root.addEventListener('click', (e) => {
    const view = (e.target as Element).closest<HTMLElement>('[data-view]')?.dataset.view
    if (view === 'home') resetView()
    if (view === 'carol') carol()
    if (view === 'person') {
      if (person) resetView()
      else enterPerson()
      ;(e.target as HTMLElement).blur() // 이어서 누른 키가 버튼에 먹히지 않게
    }
    if (view === 'night') {
      night = !night
      const button = (e.target as Element).closest<HTMLButtonElement>('[data-view]')!
      button.textContent = night ? '☀️ 낮' : '🌙 밤'
      button.setAttribute('aria-pressed', String(night))
      root.classList.toggle('night', night)
      applyLight()
      draw()
    }
  })

  let shownPlan: State['plan'] = null
  let shownPlanId = ''
  let shown: unknown[] = []
  let shownFinishes: State['finishes'] | null = null
  function render(s: State) {
    if (!s.plan) return
    const planChanged = s.plan !== shownPlan
    if (planChanged) spot = null
    if (planChanged || s.finishes !== shownFinishes) buildHouse(s)
    shownFinishes = s.finishes
    // 가구와 상관없는 변경에는 다시 만들지 않는다
    const next = [s.items, s.catalog, s.selectedId]
    if (planChanged || next.some((v, i) => v !== shown[i])) buildFurniture(s)
    shown = next
    // 다른 도면을 열었을 때만 시점을 처음으로
    const switched = shownPlanId !== s.planId
    shownPlan = s.plan
    shownPlanId = s.planId
    if (switched) resetView()
    else draw()
  }

  new ResizeObserver(() => {
    if (!store.get().plan) return fit()
    if (!person && !touched) return resetView()
    fit()
    draw()
  }).observe(root)

  store.subscribe(render)
}
