// Generates Fintra's app icons: the receipt, a white bill with a torn edge
// and a green "logged" dot on brand blue. Writes the Android launcher icons
// (legacy, round and adaptive foreground), the web/PWA icons and favicon.ico.
//
//   node scripts/android/make-icons.mjs

import sharp from "sharp"
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
const res = join(root, "android", "app", "src", "main", "res")
const BRAND = "#3355e0"

// Drawn on a 108×108 canvas (Android's adaptive icon grid), inside the
// 66-unit safe zone so launcher masks never clip it. The two lines are holes
// in the bill (not blue paint), so Android 13's one-colour themed icon keeps
// them. The same shape is BrandMark in src/components/common/BrandMark.tsx
// and public/icon.svg: change all three together.
export const RECEIPT =
  "M35 26 H73 A5 5 0 0 1 78 31 V81 L72 76 L66 81 L60 76 L54 81 L48 76 L42 81 L36 76 L30 81 V31 A5 5 0 0 1 35 26 Z" +
  " M41 37 A3 3 0 0 0 41 43 H67 A3 3 0 0 0 67 37 Z" +
  " M41 49 A3 3 0 0 0 41 55 H55 A3 3 0 0 0 55 49 Z"
const glyph = `
  <path d="${RECEIPT}" fill="#ffffff" fill-rule="evenodd"/>
  <circle cx="65" cy="64" r="6.5" fill="#3ddc8f"/>`

const svg = (body, size = 108) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 108 108">${body}</svg>`)

// Full icon for launchers without adaptive icons: the mark scaled up a bit.
const zoomed = `<g transform="translate(54,54) scale(1.25) translate(-54,-54)">${glyph}</g>`
const square = svg(`<rect width="108" height="108" rx="24" fill="${BRAND}"/>${zoomed}`)
const round = svg(`<circle cx="54" cy="54" r="54" fill="${BRAND}"/>${zoomed}`)
const foreground = svg(glyph)

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }

const render = (src, size) => sharp(src, { density: 72 * (size / 108) * 4 }).resize(size, size).png()

async function png(src, size, file) {
  mkdirSync(dirname(file), { recursive: true })
  await render(src, size).toFile(file)
}

for (const [name, scale] of Object.entries(densities)) {
  const dir = join(res, `mipmap-${name}`)
  await png(square, 48 * scale, join(dir, "ic_launcher.png"))
  await png(round, 48 * scale, join(dir, "ic_launcher_round.png"))
  await png(foreground, 108 * scale, join(dir, "ic_launcher_foreground.png"))
}

// Web / PWA icons.
const pub = join(root, "public")
await png(square, 192, join(pub, "icon-192.png"))
await png(square, 512, join(pub, "icon-512.png"))
await png(svg(`<rect width="108" height="108" fill="${BRAND}"/>${zoomed}`), 180, join(pub, "apple-touch-icon.png"))

// favicon.ico: 16, 32 and 48 px PNGs in an ICO container.
const sizes = [16, 32, 48]
const pngs = await Promise.all(sizes.map((n) => render(square, n).toBuffer()))
const head = Buffer.alloc(6 + 16 * sizes.length)
head.writeUInt16LE(0, 0) // reserved
head.writeUInt16LE(1, 2) // type: icon
head.writeUInt16LE(sizes.length, 4)
let offset = head.length
sizes.forEach((n, i) => {
  const e = 6 + 16 * i
  head.writeUInt8(n, e)
  head.writeUInt8(n, e + 1)
  head.writeUInt16LE(1, e + 4) // colour planes
  head.writeUInt16LE(32, e + 6) // bits per pixel
  head.writeUInt32LE(pngs[i].length, e + 8)
  head.writeUInt32LE(offset, e + 12)
  offset += pngs[i].length
})
writeFileSync(join(root, "src", "app", "favicon.ico"), Buffer.concat([head, ...pngs]))

console.log("Icons written.")
