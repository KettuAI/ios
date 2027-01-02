import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { fill, sentence, setLanguage, t } from '@/i18n'
import chinese from '@/i18n/zh-Hans.json'

const src = path.join(import.meta.dirname, '../src')
const code = fs
  .readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file))
  .map((file) => fs.readFileSync(path.join(src, file), 'utf8'))
  .join('\n')
const names = (text: string) => [...text.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort()

afterEach(() => setLanguage('en'))

describe('texts', () => {
  it('keeps no text that nothing says', () => {
    const quoted = (text: string) => [`'${text.replaceAll("'", "\\'")}'`, `"${text}"`]
    expect(
      Object.keys(chinese).filter((text) => !quoted(text).some((q) => code.includes(q))),
    ).toEqual([])
  })
  it('asks for no value in Chinese that the English does not have', () => {
    // A count may be told another way in the other language, under a name of its own.
    const own = new Set(['Committed {subject} and {n} more'])
    const wrong = Object.entries(chinese).filter(
      ([english, text]) =>
        !own.has(english) && names(text).some((name) => !names(english).includes(name)),
    )
    expect(wrong).toEqual([])
  })
  it('counts', () => {
    expect(fill('edited {n|file|files}', { n: 1 })).toBe('edited 1 file')
    expect(fill('edited {n|file|files}', { n: 3 })).toBe('edited 3 files')
    setLanguage('zh-Hans')
    expect(t('edited {n|file|files}', { n: 3 })).toBe('编辑了 3 个文件')
    expect(sentence(['a', 'b'])).toBe('A，b')
  })
})
