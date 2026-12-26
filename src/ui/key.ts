import * as T from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export interface KeySpec { label: string; wrong: number[]; genuine: string | null; genuineSite: string | null; tarnish: number }
const PITCH = 0.5, MAX = 14, TOP = 0.42
/** Depth of the cut for a character: five steps, as on a real pin-tumbler key. */
export const depth = (c: string) => { const n = c.codePointAt(0)!; return ((n * 7 + (n >> 3) * 5) % 5) / 4 }
const NOISE = `float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return vn(p)*.5+vn(p*2.1+3.)*.27+vn(p*4.3+9.)*.15+vn(p*9.1)*.08; }`

function shape(chars: string[], bow: 'round' | 'square') {
  const s = new T.Shape(), len = Math.max(5, chars.length) * PITCH + 0.7, y = (c: string) => TOP - 0.1 - depth(c) * 0.5, w = 0.15
  s.moveTo(0, -0.62); s.lineTo(len - 0.28, -0.62); s.lineTo(len + 0.12, -0.12)
  for (let i = chars.length - 1; i >= 0; i--) { const x = 0.55 + i * PITCH, h = y(chars[i]); if (i === chars.length - 1) s.lineTo(x + w + 0.16, TOP); s.lineTo(x + w * 0.62, h); s.lineTo(x - w * 0.62, h); s.lineTo(x - PITCH / 2, Math.min(TOP, Math.max(h, i ? y(chars[i - 1]) : TOP) + 0.17)) }
  s.lineTo(0.12, TOP); s.lineTo(0.12, 0.72); s.lineTo(-0.16, 0.72)
  if (bow === 'round') s.absarc(-1.72, 0, 1.72, 0.43, Math.PI * 2 - 0.43, false)
  else { s.lineTo(-0.16, 1.02); s.quadraticCurveTo(-0.16, 1.42, -0.6, 1.42); s.lineTo(-2.7, 1.42); s.quadraticCurveTo(-3.3, 1.42, -3.3, 0.85); s.lineTo(-3.3, -0.85); s.quadraticCurveTo(-3.3, -1.42, -2.7, -1.42); s.lineTo(-0.6, -1.42); s.quadraticCurveTo(-0.16, -1.42, -0.16, -1.02) }
  s.lineTo(-0.16, -0.82); s.lineTo(0, -0.82); s.closePath()
  const hole = new T.Path(); hole.absarc(-2.72, 0, 0.3, 0, Math.PI * 2, true); s.holes.push(hole); return { s, len }
}
/** Engraving drawn to a texture: letters over their cuts, and the full name round the bow. */
function engrave(chars: string[], wrong: Set<number>, ink: string, bad: string) {
  const c = document.createElement('canvas'), px = 150; c.width = MAX * PITCH * px; c.height = px * 0.62; const g = c.getContext('2d')!; g.font = `700 ${px * 0.4}px "Schibsted Grotesk Variable", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'
  chars.forEach((ch, i) => { const x = (0.25 + i * PITCH) * px, y = c.height / 2; if (wrong.has(i)) { g.fillStyle = bad; g.beginPath(); g.roundRect(x - px * 0.2, y - px * 0.25, px * 0.4, px * 0.5, px * 0.07); g.fill(); g.fillStyle = '#fff' } else { g.fillStyle = ink[1] === 'f' ? 'rgba(30,5,0,.7)' : 'rgba(255,255,255,.35)'; g.fillText(ch, x, y + 5); g.fillStyle = ink } g.fillText(ch, x, y + 2) })
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t
}
export function makeKey(box: HTMLElement) {
  const gl = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 0.92; gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap; gl.domElement.setAttribute('aria-hidden', 'true'); box.prepend(gl.domElement)
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 0.1, 80), pm = new T.PMREMGenerator(gl), env = pm.fromScene(new RoomEnvironment(), 0.02).texture; scene.environment = env; scene.environmentIntensity = 0.75
  const sun = new T.DirectionalLight(0xfff1d6, 3.4); sun.position.set(-4, 7, 9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 9; sun.shadow.bias = -0.0008; Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 7, bottom: -7, near: 1, far: 30 }); scene.add(sun)
  const wall = new T.Mesh(new T.PlaneGeometry(60, 40), new T.ShadowMaterial({ color: 0x00140e, opacity: 0.5 })); wall.position.z = -1.5; wall.receiveShadow = true; scene.add(wall)
  const metal = (hex: number, rust: number) => { const u = { uTar: { value: 0 } }, m = new T.MeshPhysicalMaterial({ color: hex, metalness: 1, roughness: 0.27, clearcoat: 0.25, clearcoatRoughness: 0.3 }), to = new T.Color(rust)
    m.onBeforeCompile = s => { s.uniforms.uTar = u.uTar; s.uniforms.uRust = { value: to }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vObj; uniform float uTar; uniform vec3 uRust; ${NOISE}`)
        .replace('#include <color_fragment>', `float grain=vn(vec2(vObj.x*3.,vObj.y*120.)); float spots=fbm(vObj.xy*1.5+vObj.z+4.); float edge=1.05-uTar*.72; float tar=smoothstep(edge,edge+.13,spots+uTar*.28+fbm(vObj.xy*8.)*.16)*step(.01,uTar); diffuseColor.rgb*=.9+.14*grain; diffuseColor.rgb=mix(diffuseColor.rgb,uRust*(.55+.9*fbm(vObj.xy*14.)),tar);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness+.12*grain,.93,tar);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(metalness,.12,tar);') }
    return { m, u } }
  const brass = metal(0xe2a93b, 0x4a1c0c), nickel = metal(0xd9dee0, 0x4a4a44), all = new T.Group(); scene.add(all)
  interface K { g: T.Group; mesh: T.Mesh; text: T.Mesh; len: number }
  const make = (m: T.Material): K => { const g = new T.Group(), mesh = new T.Mesh(new T.BufferGeometry(), m), text = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false })); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh, text); all.add(g); return { g, mesh, text, len: 0 } }
  const a = make(brass.m), b = make(nickel.m); b.g.visible = false
  const cut = (k: K, word: string, bow: 'round' | 'square', wrong: number[], ink: string) => {
    const chars = [...word].slice(0, MAX), { s, len } = shape(chars, bow), geo = new T.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.04, bevelSegments: 5, curveSegments: 64 }); k.mesh.geometry.dispose(); k.mesh.geometry = geo; k.len = len
    const mat = k.text.material as T.MeshBasicMaterial; mat.map?.dispose(); mat.map = engrave(chars, new Set(wrong), ink, '#a3142b'); mat.needsUpdate = true; k.text.scale.set(MAX * PITCH, 0.62, 1); k.text.position.set(0.55 - 0.25 + (MAX * PITCH) / 2, -0.4, 0.262)
  }
  const mq = matchMedia('(prefers-reduced-motion: reduce)'); let spec: KeySpec = { label: 'example', wrong: [], genuine: null, genuineSite: null, tarnish: 0 }, W = 1, H = 1, raf = 0, seen = true, dead = false, before = 0, t = 0, turn = 0, tilt = 0, gt = 0, gx = 0, slide = 0, enter = 1, drag: { x: number; y: number } | null = null
  const frame = () => { const two = !!spec.genuine, span = 3.5 + Math.max(a.len, two ? b.len : 0), f = 2 * Math.tan((cam.fov * Math.PI) / 360), small = W < 620, h = two ? (small ? 6.4 : 7.2) : small ? 4.2 : 5.4, z = Math.max(h / f, (span * (small ? 1.12 : 1.1)) / f / cam.aspect); cam.position.set((span - 7) / 2 + (small ? 0 : -0.1), 0, z); cam.position.y = -0.25; cam.lookAt(cam.position.x, -0.25, 0); cam.updateProjectionMatrix() }
  const draw = (now: number) => {
    raf = 0; const still = mq.matches, dt = Math.min(0.04, (now - before) / 1000 || 0.016); before = now; if (!still) t += dt; const e = still ? 1 : 1 - Math.exp(-dt * 5)
    enter += (0 - enter) * (still ? 1 : 1 - Math.exp(-dt * 4)); slide += ((spec.genuine ? 1 : 0) - slide) * e; for (const [m, v] of [[brass, spec.tarnish], [nickel, 0]] as const) m.u.uTar.value += (v - m.u.uTar.value) * (still ? 1 : 1 - Math.exp(-dt * 1.8)); if (!drag) { gt *= 1 - e * 0.35; gx *= 1 - e * 0.35 } turn += (gt - turn) * e; tilt += (gx - tilt) * e
    a.g.position.set(enter * 3, slide * 1.62, 0); a.g.rotation.x = enter * 2.4; b.g.visible = slide > 0.01; b.g.position.set((1 - slide) * 7, -1.62, 0); b.g.rotation.x = (1 - slide) * 1.8
    all.rotation.set(-0.16 + tilt + (still ? 0 : Math.sin(t * 0.7) * 0.035), 0.2 + turn + (still ? 0 : Math.sin(t * 0.5) * 0.09), W < 620 ? 0 : 0.05); gl.render(scene, cam)
    if (seen && !dead && (!still || drag)) raf = requestAnimationFrame(draw)
  }
  const kick = () => { if (!raf && !dead) { before = performance.now(); raf = requestAnimationFrame(draw) } }
  const size = () => { W = box.clientWidth; H = box.clientHeight; gl.setPixelRatio(Math.min(2, devicePixelRatio || 1)); gl.setSize(W, H); cam.aspect = W / H; frame(); kick() }
  const c = gl.domElement
  c.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId); kick() }); c.addEventListener('pointermove', e => { if (!drag) return; gt = T.MathUtils.clamp(gt + (e.clientX - drag.x) * 0.006, -1.1, 1.1); if (e.pointerType === 'mouse') gx = T.MathUtils.clamp(gx + (e.clientY - drag.y) * 0.006, -0.8, 0.8); drag = { x: e.clientX, y: e.clientY } }); for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { drag = null })
  const ro = new ResizeObserver(size), io = new IntersectionObserver(x => { seen = x[x.length - 1].isIntersecting; if (seen) kick() }); ro.observe(box); io.observe(box); mq.addEventListener('change', kick); size()
  return {
    set(n: KeySpec) { const recut = n.label !== spec.label || !a.len; const old = spec; spec = n; const rusty = n.tarnish >= 0.45; if (recut || n.wrong.join() !== old.wrong.join() || rusty !== old.tarnish >= 0.45) cut(a, n.label, 'round', n.wrong, rusty ? '#ffeccb' : '#3a2205'); if (recut && a.len) enter = 1; if (n.genuine && (n.genuine !== old.genuine || !b.len)) { cut(b, n.genuine, 'square', [], '#1c2326'); slide = 0 } frame(); kick() },
    stop() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); mq.removeEventListener('change', kick); for (const k of [a, b]) { k.mesh.geometry.dispose(); k.text.geometry.dispose(); const m = k.text.material as T.MeshBasicMaterial; m.map?.dispose(); m.dispose() } brass.m.dispose(); nickel.m.dispose(); env.dispose(); pm.dispose(); gl.dispose(); c.remove() },
  }
}
