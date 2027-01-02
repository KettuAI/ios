// extract.mjs <core-free-icons index.js> <aliases.json> <names...> : writes icons.json, the outlines make-font.py draws.
// The icons are Hugeicons' free set (MIT).
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
const [from, aliasFile, ...names] = process.argv.slice(2)
const set = await import(pathToFileURL(from).href),
  alias = JSON.parse(fs.readFileSync(aliasFile, 'utf8'))
const kebab = (n) =>
  n
    .replace(/Icon$/, '')
    .replace(/([a-z])([A-Z0-9])/g, '$1-$2')
    .replace(/([0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
const n = (x) => +(+x).toFixed(3)
const arc = (cx, cy, rx, ry) =>
  `M${n(cx - rx)} ${n(cy)}A${rx} ${ry} 0 1 0 ${n(+cx + +rx)} ${n(cy)}A${rx} ${ry} 0 1 0 ${n(cx - rx)} ${n(cy)}Z`
const d = (tag, a) => {
  if (tag === 'path') return a.d
  if (tag === 'circle') return arc(+a.cx, +a.cy, +a.r, +a.r)
  if (tag === 'ellipse') return arc(+a.cx, +a.cy, +a.rx, +a.ry)
  if (tag === 'line') return `M${a.x1} ${a.y1}L${a.x2} ${a.y2}`
  if (tag === 'rect') {
    const x = +a.x,
      y = +a.y,
      w = +a.width,
      h = +a.height,
      r = +(a.rx ?? 0)
    return r
      ? `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
      : `M${x} ${y}H${x + w}V${y + h}H${x}Z`
  }
  throw new Error(tag)
}
const out = {}
for (const name of names) {
  const key = alias[name] ?? name,
    icon = set[key] ?? set[key + 'Icon']
  if (!icon) throw new Error('no icon ' + name)
  out[kebab(name)] = icon.map(([tag, a]) => ({
    d: d(tag, a),
    ...(a.fill && a.fill !== 'none' ? { fill: true } : {}),
  }))
}
fs.writeFileSync(
  new URL('./icons.json', import.meta.url),
  JSON.stringify(
    Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1))),
    null,
    1,
  ) + '\n',
)
console.log(Object.keys(out).length, 'icons')
