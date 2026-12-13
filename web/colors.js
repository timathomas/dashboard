/**
 * Your colors: a theme made from a photo of the car's own dashboard, or set by hand.
 *
 * The photo never leaves the phone and is not kept: it is drawn small on a canvas,
 * its pixels are grouped into eight colors (k-means in CIELAB, where distance
 * follows what the eye sees), and four of them become the theme:
 *
 * - Background: the largest group, kept as dark (or as light) as a screen needs.
 * - Boxes: the background a step lighter. Lines: a step further.
 * - Writing: the group that stands out most from the background, brought to the
 *   lightness of screen figures (or darkness, on a light background) and checked
 *   for contrast of at least 7:1 against the background.
 * - Highlight: the most colourful group that covers a fair share of the photo,
 *   such as a needle or backlight, made bright enough to see (3:1 on the boxes).
 *
 * Warning, alert and good colours stay the usual yellow, red and green so they
 * keep their meaning. Any colour can be changed by hand or by tapping the photo.
 * The theme is saved per vehicle as S.custom = { bg, panel, ink, acc }.
 */

const $ = s => document.querySelector(s)
const $$ = s => [...document.querySelectorAll(s)]

/* ---------- colour maths ---------- */
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const rgb2hex = c =>
  '#' +
  c
    .map(v =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
const lin = v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const gam = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
const fLab = t => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116)
const fInv = t => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27))
const WX = 0.95047,
  WZ = 1.08883

function rgb2lab([r, g, b]) {
  ;[r, g, b] = [lin(r), lin(g), lin(b)]
  const x = fLab((0.4124 * r + 0.3576 * g + 0.1805 * b) / WX),
    y = fLab(0.2126 * r + 0.7152 * g + 0.0722 * b),
    z = fLab((0.0193 * r + 0.1192 * g + 0.9505 * b) / WZ)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
function lab2rgb([L, a, b]) {
  const y = (L + 16) / 116,
    X = WX * fInv(y + a / 500),
    Y = fInv(y),
    Z = WZ * fInv(y - b / 200)
  return [
    3.2406 * X - 1.5372 * Y - 0.4986 * Z,
    -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
    0.0557 * X - 0.204 * Y + 1.057 * Z,
  ].map(gam)
}
const lab2hex = l => rgb2hex(lab2rgb(l))
const hex2lab = h => rgb2lab(hex2rgb(h))
const lum = h => {
  const [r, g, b] = hex2rgb(h).map(lin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a, b) => {
  const x = lum(a),
    y = lum(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
const chroma = l => Math.hypot(l[1], l[2])
const dE = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
// the same hue at another lightness, with the colourfulness capped
const atL = (l, L, cMax = 200) => {
  const c = chroma(l),
    k = c > cMax ? cMax / c : 1
  return [Math.max(0, Math.min(100, L)), l[1] * k, l[2] * k]
}
// move lightness away from `against` until the contrast reaches `min`
function readable(l, against, min) {
  const dark = lum(against) > 0.18
  let L = l[0]
  for (let i = 0; i < 101; i++) {
    const h = lab2hex(atL(l, L))
    if (contrast(h, against) >= min) return h
    L += dark ? -1 : 1
    if (L < 0 || L > 100) break
  }
  return dark ? '#000000' : '#ffffff'
}
const isDark = bg => lum(bg) < 0.18

/* ---------- reading a photo ---------- */
function kmeans(px, k) {
  const n = px.length
  // start from the average, then keep adding the pixel furthest from every centre
  const mean = [0, 0, 0]
  for (const p of px) for (let j = 0; j < 3; j++) mean[j] += p[j] / n
  const C = [mean],
    step = Math.max(1, Math.floor(n / 3000))
  while (C.length < k) {
    let best = null,
      bd = -1
    for (let i = 0; i < n; i += step) {
      let d = Infinity
      for (const c of C) d = Math.min(d, dE(px[i], c))
      if (d > bd) ((bd = d), (best = px[i]))
    }
    C.push(best.slice())
  }
  const as = new Int32Array(n)
  for (let it = 0; it < 12; it++) {
    const S = C.map(() => [0, 0, 0, 0])
    for (let i = 0; i < n; i++) {
      let bi = 0,
        bd = Infinity
      for (let j = 0; j < k; j++) {
        const d = dE(px[i], C[j])
        if (d < bd) ((bd = d), (bi = j))
      }
      as[i] = bi
      const s = S[bi]
      s[0] += px[i][0]
      s[1] += px[i][1]
      s[2] += px[i][2]
      s[3]++
    }
    S.forEach((s, j) => s[3] && (C[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]))
  }
  const cnt = new Array(k).fill(0)
  for (let i = 0; i < n; i++) cnt[as[i]]++
  return C.map((lab, j) => ({ lab, share: cnt[j] / n }))
    .filter(g => g.share > 0)
    .sort((a, b) => b.share - a.share)
}

export function paletteFrom(groups) {
  const bgG = groups[0],
    dark = bgG.lab[0] < 55
  const bgLab = atL(
    bgG.lab,
    dark ? Math.min(Math.max(bgG.lab[0], 5), 24) : Math.max(bgG.lab[0], 88),
    30,
  )
  const bg = lab2hex(bgLab)
  const panel = boxesFor(bg)
  // writing: whatever stands out most from the background
  const rest = groups.slice(1).filter(g => g.share >= 0.01)
  const inkG = rest.reduce(
    (m, g) => (!m || Math.abs(g.lab[0] - bgLab[0]) > Math.abs(m.lab[0] - bgLab[0]) ? g : m),
    null,
  )
  // the photo's writing, brightened (or darkened) to the clean figures of a screen
  const inkSeed =
    inkG && Math.abs(inkG.lab[0] - bgLab[0]) > 25
      ? atL(inkG.lab, dark ? Math.max(inkG.lab[0], 90) : Math.min(inkG.lab[0], 16), 25)
      : atL(bgLab, dark ? 92 : 12, 12)
  const ink = readable(inkSeed, bg, 7)
  // highlight: colourful and not tiny; a lone glint does not count
  const accG = rest
    .filter(g => g !== inkG && chroma(g.lab) >= 22 && g.share >= 0.004)
    .sort((a, b) => chroma(b.lab) * Math.sqrt(b.share) - chroma(a.lab) * Math.sqrt(a.share))[0]
  const acc = accG ? readable(accG.lab, panel, 3) : dark ? '#f9322b' : '#c1211a'
  return { bg, panel, ink, acc }
}

// a box one step off the background, toward the writing
export function boxesFor(bg) {
  const l = hex2lab(bg)
  return lab2hex(atL(l, isDark(bg) ? l[0] + 6 : Math.min(100, l[0] + 6)))
}

async function readPhoto(file, cv) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const big = 900 / Math.max(img.naturalWidth, img.naturalHeight)
    const k = Math.min(1, big)
    cv.width = Math.round(img.naturalWidth * k)
    cv.height = Math.round(img.naturalHeight * k)
    const x = cv.getContext('2d', { willReadFrequently: true })
    x.drawImage(img, 0, 0, cv.width, cv.height)
    // the colours are worked out from a small copy: 120 px on the long side is plenty
    const s = Math.min(1, 120 / Math.max(cv.width, cv.height)),
      w = Math.max(1, Math.round(cv.width * s)),
      h = Math.max(1, Math.round(cv.height * s)),
      sm = document.createElement('canvas')
    sm.width = w
    sm.height = h
    const sx = sm.getContext('2d', { willReadFrequently: true })
    sx.drawImage(cv, 0, 0, w, h)
    const d = sx.getImageData(0, 0, w, h).data,
      px = []
    for (let i = 0; i < d.length; i += 4) px.push(rgb2lab([d[i], d[i + 1], d[i + 2]]))
    return kmeans(px, 8)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/* ---------- painting the page ---------- */
const TOKENS = [
  '--bg',
  '--panel',
  '--line',
  '--ink',
  '--dim',
  '--acc',
  '--on',
  '--arc',
  '--warn',
  '--bad',
  '--ok',
]

export function themeVars(c) {
  const dark = isDark(c.bg),
    pL = hex2lab(c.panel),
    [r, g, b] = hex2rgb(c.ink)
  return {
    '--bg': c.bg,
    '--panel': c.panel,
    '--line': lab2hex(atL(pL, dark ? pL[0] + 8 : pL[0] - 12)),
    '--ink': c.ink,
    '--dim': `rgba(${r}, ${g}, ${b}, 0.6)`,
    '--acc': c.acc,
    '--on': contrast('#ffffff', c.acc) >= contrast('#000000', c.acc) ? '#ffffff' : '#000000',
    '--arc': c.ink,
    '--warn': dark ? '#fbbf24' : '#a26a04',
    '--bad': dark ? (dE(hex2lab(c.acc), hex2lab('#f9322b')) < 30 ? c.acc : '#f9322b') : '#c1211a',
    '--ok': dark ? '#34d399' : '#0f8a5f',
  }
}

// set (or clear) the custom tokens on <html>; inline values outrank the theme blocks
export function paintCustom(c, on) {
  const st = document.documentElement.style
  if (!on || !c) return TOKENS.forEach(t => st.removeProperty(t))
  const v = themeVars(c)
  TOKENS.forEach(t => st.setProperty(t, v[t]))
}

/* ---------- the screen for choosing them ---------- */
const ROLES = [
  ['bg', 'Background'],
  ['panel', 'Boxes'],
  ['ink', 'Writing'],
  ['acc', 'Highlight'],
]

export function initColors({ S, saveS, applyS }) {
  const ov = $('#colors'),
    cv = $('#cPhoto'),
    note = $('#cNote')
  let prev = null,
    pick = 'acc',
    groups = null

  const draw = () => {
    $$('#cRoles .cRole').forEach(el => {
      const r = el.dataset.r
      el.classList.toggle('on', r === pick)
      el.querySelector('input').value = S.custom[r]
    })
    const c = S.custom,
      bad = []
    if (contrast(c.ink, c.panel) < 4.5) bad.push('the writing is hard to read on the boxes')
    if (contrast(c.acc, c.panel) < 2) bad.push('the highlight is hard to see')
    $('#cWarn').hidden = !bad.length
    $('#cWarnT').textContent = bad.length ? 'Heads up: ' + bad.join(', and ') + '.' : ''
    applyS()
  }
  const set = (r, hex) => {
    S.custom[r] = hex
    if (r === 'bg') S.custom.panel = boxesFor(hex)
    draw()
  }

  function open() {
    prev = { theme: S.theme, custom: S.custom && { ...S.custom } }
    if (!S.custom) {
      // start from what is on screen now
      const g = n => getComputedStyle(document.body).getPropertyValue(n).trim()
      const toHex = v => (v.startsWith('#') && v.length === 7 ? v : null)
      S.custom = {
        bg: toHex(g('--bg')) || '#10151c',
        panel: toHex(g('--panel')) || '#19222c',
        ink: toHex(g('--ink')) || '#e8eef4',
        acc: toHex(g('--acc')) || '#f9322b',
      }
    }
    S.theme = 'custom'
    pick = 'acc'
    ov.hidden = false
    ov.scrollTop = 0
    draw()
  }
  function close(keep) {
    ov.hidden = true
    if (keep) saveS()
    else {
      S.theme = prev.theme
      S.custom = prev.custom
      applyS()
    }
    cv.hidden = true
    $('#cTap').hidden = true
    $('#cRedo').hidden = true
    groups = null
  }

  async function fromFile(file) {
    if (!file) return
    note.textContent = 'Reading the colors…'
    try {
      groups = await readPhoto(file, cv)
      S.custom = paletteFrom(groups)
      cv.hidden = false
      $('#cTap').hidden = false
      $('#cRedo').hidden = false
      note.textContent = 'Here are colors from your photo. Change any of them below.'
      draw()
    } catch (e) {
      note.textContent = 'That photo could not be read. Try another one.'
    }
  }

  ;['#cCam', '#cLib'].forEach(sel => {
    const inp = $(sel)
    inp.onchange = () => {
      fromFile(inp.files[0])
      inp.value = ''
    }
  })
  $('#cTake').onclick = () => $('#cCam').click()
  $('#cChoose').onclick = () => $('#cLib').click()
  $('#cRedo').onclick = () => {
    if (!groups) return
    S.custom = paletteFrom(groups)
    draw()
  }
  $('#cFix').onclick = () => {
    const c = S.custom
    if (contrast(c.ink, c.panel) < 4.5) c.ink = readable(hex2lab(c.ink), c.panel, 7)
    if (contrast(c.acc, c.panel) < 2) c.acc = readable(hex2lab(c.acc), c.panel, 3)
    draw()
  }
  $$('#cRoles .cRole').forEach(el => {
    el.onclick = () => {
      pick = el.dataset.r
      draw()
    }
    el.querySelector('input').oninput = e => {
      pick = el.dataset.r
      set(pick, e.target.value)
    }
  })
  // tap the photo: the average of a small patch around the finger
  cv.onclick = e => {
    const r = cv.getBoundingClientRect(),
      x = Math.round(((e.clientX - r.left) / r.width) * cv.width),
      y = Math.round(((e.clientY - r.top) / r.height) * cv.height),
      R = 4,
      d = cv
        .getContext('2d', { willReadFrequently: true })
        .getImageData(Math.max(0, x - R), Math.max(0, y - R), 2 * R + 1, 2 * R + 1).data,
      m = [0, 0, 0]
    for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) m[j] += d[i + j]
    const n = d.length / 4
    set(pick, rgb2hex(m.map(v => v / n)))
  }
  $('#cDone').onclick = () => close(true)
  $('#cCancel').onclick = () => close(false)
  $('#cOpen').onclick = open

  return { open }
}

// for the checks in node
export const _t = { rgb2lab, lab2hex, kmeans, readable }
