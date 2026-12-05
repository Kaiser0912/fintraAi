// Generates Fintra's app icons (FIN-26): the white "f" on brand blue, the
// same mark as the sidebar logo. Writes the Android launcher icons (legacy,
// round and adaptive foreground) and the web/PWA icons.
//
//   node scripts/android/make-icons.mjs

import sharp from "sharp"
import { mkdirSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
const res = join(root, "android", "app", "src", "main", "res")
const BRAND = "#3355e0"

// The "f." (white f, green dot) drawn on a 108×108 canvas (Android's adaptive icon grid). It sits
// inside the 66-unit safe zone so launcher masks never clip it.
const glyph = `
  <g fill="none" stroke="#ffffff" stroke-linecap="round" transform="translate(0,-3)">
    <path d="M50 77 V48 A11 11 0 0 1 61 37 H65" stroke-width="10.5"/>
    <path d="M42 54 H60" stroke-width="9.5"/>
    <circle cx="66" cy="72" r="5.5" fill="#3ddc8f" stroke="none"/>
  </g>`

const svg = (body, size = 108) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 108 108">${body}</svg>`)

// Full icon for launchers without adaptive icons: the mark scaled up a bit.
const zoomed = `<g transform="translate(54,54) scale(1.35) translate(-54,-54)">${glyph}</g>`
const square = svg(`<rect width="108" height="108" rx="24" fill="${BRAND}"/>${zoomed}`)
const round = svg(`<circle cx="54" cy="54" r="54" fill="${BRAND}"/>${zoomed}`)
const foreground = svg(glyph)

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }

async function png(src, size, file) {
  mkdirSync(dirname(file), { recursive: true })
  await sharp(src, { density: 72 * (size / 108) * 4 }).resize(size, size).png().toFile(file)
}

for (const [name, scale] of Object.entries(densities)) {
  const dir = join(res, `mipmap-${name}`)
  await png(square, 48 * scale, join(dir, "ic_launcher.png"))
  await png(round, 48 * scale, join(dir, "ic_launcher_round.png"))
  await png(foreground, 108 * scale, join(dir, "ic_launcher_foreground.png"))
}

// Web / PWA icons (the old purple ones predate the redesign).
const pub = join(root, "public")
await png(square, 192, join(pub, "icon-192.png"))
await png(square, 512, join(pub, "icon-512.png"))
await png(svg(`<rect width="108" height="108" fill="${BRAND}"/>${zoomed}`), 180, join(pub, "apple-touch-icon.png"))

console.log("Icons written.")
