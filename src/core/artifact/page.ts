import { ARTIFACT_ENTRY } from '@shared/artifact-files'
import { RUNTIME_VERSION } from '@shared/artifact-capabilities'
import { NO_LINK_LOOKUPS_META, sandboxFrameCsp } from '@shared/artifact-policy'
import { markSources, sourceMark } from '@shared/artifact-source'
import { dirOf, inlineHtml } from '@shared/inline-html'
import { doctypeEnd } from '@shared/leading-markup'
import files from '@shared/page/files'
import runtime from '@shared/page/runtime'
import { BRIDGE } from './bridge'
import { dataUrlOf, textOf, type Version } from './files'

/** What is larger than this the page asks for once it runs. */
const INLINE = 4 * 1024 * 1024
// A document that is written rather than answered cannot set these two itself.
const policy = (strict: boolean) =>
  sandboxFrameCsp(strict ? 'strict' : 'default')
    .split('; ')
    .filter((rule) => !/^(sandbox|frame-ancestors)\b/.test(rule))
    .join('; ')
const json = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')
const VIEWPORT = /<meta\b[^>]*\bname\s*=\s*["']?viewport\b[^>]*>/gi

/** A page of a version as one text that needs no address: what lies beside it is put into it, the
 *  app's scripts come first, and it may load from nowhere but the places an artifact may. */
export async function pageHtml(
  version: Version,
  {
    path = ARTIFACT_ENTRY,
    html,
    width,
  }: {
    path?: string
    /** The page itself, where it is no file of the version. */
    html?: string
    /** It is laid out this wide and fitted to its room, not at the width of the screen. */
    width?: number
  } = {},
): Promise<string> {
  const { content } = version
  const source =
    html ?? (path === ARTIFACT_ENTRY && content.html ? content.html : await textOf(version, path))
  if (source === null) throw new Error(`There is no ${path}`)
  const known = new Set(content.files.map((f) => f.path))
  const size = new Map(content.files.map((f) => [f.path, f.size]))
  // Its tags say where in the file they are, so a comment can name one.
  const mark = sourceMark()
  const whole = await inlineHtml({
    html: markSources(source, mark),
    path,
    files: known,
    readText: (file) => textOf(version, file),
    readDataUrl: async (file) => ((size.get(file) ?? 0) > INLINE ? null : dataUrlOf(version, file)),
  })
  const fitted = width ? whole.replace(VIEWPORT, '') : whole
  const own = { v: RUNTIME_VERSION, transport: 'port', path, mark, version: content.version }
  const head =
    `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy(content.strict === true)}">` +
    NO_LINK_LOOKUPS_META +
    `<meta name="viewport" content="width=${width ?? 'device-width'}${width ? '' : ', initial-scale=1'}">` +
    `<script>${BRIDGE}</script>` +
    `<script>(()=>{${files};__kettuSandboxShim.start(${json({ baseDir: dirOf(path), files: [...known] })})})()</script>` +
    `<script>(()=>{${runtime};__kettuRuntime.start(${json(own)})})()</script>`
  const at = doctypeEnd(fitted)
  return fitted.slice(0, at) + head + fitted.slice(at)
}
