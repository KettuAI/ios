import { parseCanvasDoc, type CanvasDoc, type CanvasPage } from '@shared/canvas-doc'
import { CANVAS_FILE } from '@shared/canvas-doc'
import { isLegacyCanvas, splitLegacyCanvas } from '@shared/canvas-legacy'
import type { Version } from './files'
import { textOf } from './files'

export interface Board {
  doc: CanvasDoc
  /** The pages that are cut out of one page, as older canvases keep them. */
  cut?: ReadonlyMap<string, string>
}
/** The canvas a version is, if it is one. */
export async function boardOf(version: Version): Promise<Board | null> {
  const { html, files } = version.content
  if (files.some((f) => f.path === CANVAS_FILE)) {
    const text = await textOf(version, CANVAS_FILE)
    return text === null ? null : { doc: parseCanvasDoc(text) }
  }
  if (!isLegacyCanvas(html)) return null
  const split = splitLegacyCanvas(html, new Set(files.map((f) => f.path)))
  return split && { doc: split.doc, cut: split.files }
}
/** The pages of one of its sheets in the order they are read: row by row, each from the left. */
export function inOrder(pages: CanvasPage[]): CanvasPage[] {
  const rows: CanvasPage[][] = []
  for (const page of [...pages].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.at(-1)
    // One that begins within the upper half of a row's first stands in that row.
    if (row && page.y < row[0]!.y + row[0]!.height / 2) row.push(page)
    else rows.push([page])
  }
  return rows.flatMap((row) => row.sort((a, b) => a.x - b.x))
}
