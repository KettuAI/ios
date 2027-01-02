'use strict'
// Turns a Mermaid diagram or an SVG into a PNG for the app. Nothing here reaches the network: the
// page allows only its own files. It keeps to what a web view from 2017 knows, which a phone with
// Android 8 may still have; there a Mermaid diagram is shown as its source.
const LARGEST = 4096
let loading = null
const loadMermaid = () =>
  (loading = loading || new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'mermaid.min.js'
    script.onload = resolve
    script.onerror = () => {
      loading = null
      reject(new Error('Mermaid did not load'))
    }
    document.head.appendChild(script)
  }))

const length = (value) => (/^\s*[\d.]+\s*(px)?\s*$/.test(value || '') ? parseFloat(value) : 0)
function measure(svg) {
  const [, , w, h] = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number)
  let width = length(svg.getAttribute('width'))
  let height = length(svg.getAttribute('height'))
  if (!width && !height) [width, height] = w > 0 && h > 0 ? [w, h] : [300, 150]
  else if (!width) width = h > 0 ? (height * w) / h : 300
  else if (!height) height = w > 0 ? (width * h) / w : 150
  return [width, height]
}

let count = 0
async function draw(kind, source, variables) {
  let svg
  if (kind === 'mermaid') {
    await loadMermaid()
    mermaid.initialize({
      startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, htmlLabels: false, theme: 'base', themeVariables: variables,
      themeCSS: '.node rect, .node polygon { rx: 8px; ry: 8px; } .cluster rect { rx: 10px; ry: 10px; stroke-dasharray: 4 3; }',
      flowchart: { htmlLabels: false, padding: 14, useMaxWidth: false },
    })
    const made = (await mermaid.render('m' + ++count, source)).svg
    svg = new DOMParser().parseFromString(made, 'text/html').querySelector('svg')
    if (!svg) throw new Error('No picture')
    svg.removeAttribute('style')
    const box = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/)
    if (box.length === 4) {
      svg.setAttribute('width', box[2])
      svg.setAttribute('height', box[3])
    }
  } else {
    for (const [name, value] of Object.entries(variables)) source = source.split(`var(${name})`).join(value)
    svg = new DOMParser().parseFromString(source, 'text/html').querySelector('svg')
  }
  for (const child of [...document.body.children]) if (child.id !== 'stage') child.remove()
  if (!svg) throw new Error('No picture')
  const [width, height] = measure(svg)
  svg.setAttribute('width', width)
  svg.setAttribute('height', height)
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const image = new Image()
  await new Promise((resolve, reject) => {
    image.onload = resolve
    image.onerror = () => reject(new Error('No picture'))
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
  })
  const scale = Math.min(3, LARGEST / width, LARGEST / height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  return { uri: canvas.toDataURL('image/png'), width, height }
}

const say = (message) => window.ReactNativeWebView.postMessage(JSON.stringify(message))
window.paint = (id, kind, source, variables) =>
  void draw(kind, source, variables).then(
    (made) => say(Object.assign({ id }, made)),
    (error) => say({ id, error: String((error && error.message) || error) }),
  )
window.addEventListener('load', () => say({ ready: true }))
