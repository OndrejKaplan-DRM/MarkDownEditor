import MarkdownIt, { type Token } from 'markdown-it'
import articleCss from './article.css?raw'
import { resolveImage } from './images'

const md = new MarkdownIt({ html: false })
const { escapeHtml } = md.utils
const rasterImage = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i
const validateLink = md.validateLink
const normalizeLink = md.normalizeLink
// Avoid percent-encoding megabytes of base64 on every edit. resolveImage
// still validates the full payload before any image reaches the HTML.
md.normalizeLink = (url) => (rasterImage.test(url) ? url : normalizeLink(url))
md.validateLink = (url) => rasterImage.test(url) || validateLink(url)

// Checkboxes are created from list structure only. Escaped markers, code and
// text such as "[x] outside a list" must survive the round trip unchanged.
md.core.ruler.push('tasks', (state) => {
  const { tokens } = state
  tokens.forEach((item, index) => {
    if (item.type !== 'list_item_open' || tokens[index + 1]?.type !== 'paragraph_open') return
    const inline = tokens[index + 2]
    const first = inline?.children?.[0]
    if (!inline || !first || first.type !== 'text') return
    const marker = /^\[([ xX])\](?:[ \t]+|(?=\n|$))/.exec(inline.content)
    if (!marker || !first.content.startsWith(marker[0])) return
    const checkbox = new state.Token('task', 'input', 0)
    checkbox.content = marker[1] === ' ' ? '' : 'checked'
    item.attrJoin('class', 'task')
    first.content = first.content.slice(marker[0].length)
    inline.children?.unshift(checkbox)
  })
})

md.renderer.rules.task = (tokens, index) => {
  const checked = tokens[index]?.content === 'checked'
  return `<input type="checkbox" disabled aria-label="Hotovo"${checked ? ' checked' : ''}> `
}

md.renderer.rules.link_open = (tokens, index) => {
  const url = String(tokens[index]?.attrGet('href') ?? '')
  if (!/^(?:https?:\/\/|mailto:|#)/i.test(url)) return '<a>'
  return `<a href="${escapeHtml(url)}" rel="noopener noreferrer">`
}

md.renderer.rules.image = (tokens, index, options, env, renderer) => {
  const token = tokens[index]
  if (!token) return ''
  const alt = escapeHtml(renderer.renderInlineAsText(token.children ?? [], options, env))
  const url = resolveImage(String(token.attrGet('src') ?? ''))
  if (!url || !rasterImage.test(url)) return `<span class="image-note">${alt || 'Obrázek'}</span>`
  return `<img src="${escapeHtml(url)}" alt="${alt}">`
}

function visibleText(token: Token) {
  if (token.type === 'code_block' || token.type === 'fence') return token.content.trimEnd()
  let text = ''
  for (const child of token.children ?? []) {
    if (child.type === 'text' || child.type === 'code_inline') text += child.content
    if (child.type === 'softbreak' || child.type === 'hardbreak') text += ' '
  }
  return text
}

type Heading = { level: number; line: number; text: string }

function parse(source: string) {
  const tokens = md.parse(source, {})
  const headings: Heading[] = []
  const ids = new Map<string, number>()
  let words = 0
  let characters = 0
  tokens.forEach((token, index) => {
    if (token.type !== 'inline' && token.type !== 'code_block' && token.type !== 'fence') return
    const text = visibleText(token).normalize('NFC')
    characters += [...text].length
    words +=
      text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[’'‑-][\p{L}\p{M}\p{N}]+)*/gu)?.length ?? 0

    const opening = tokens[index - 1]
    if (opening?.type !== 'heading_open' || !opening.map) return
    const title = text.trim()
    headings.push({ text: title, level: Number(opening.tag.slice(1)), line: opening.map[0] + 1 })

    // Keep fragment links useful in a standalone file, even with repeated headings.
    const slug =
      title
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
        .replace(/\s+/g, '-') || 'nadpis'
    let id = slug
    let suffix = ids.get(slug) ?? 0
    while (ids.has(id)) id = `${slug}-${++suffix}`
    ids.set(slug, suffix)
    ids.set(id, 0)
    opening.attrSet('id', id)
  })
  return {
    source,
    tokens,
    headings,
    counts: { words, characters, minutes: Math.ceil(words / 200) },
  }
}

// The status bar and outline update together. Only retain the last document.
let last: ReturnType<typeof parse> | undefined
function analyze(source: string) {
  if (last?.source !== source) last = parse(source)
  return last
}

export function stats(source: string) {
  return analyze(source).counts
}

export function outline(source: string) {
  return analyze(source).headings
}

const articlePolicy = [
  "default-src 'none'",
  'img-src data:',
  "style-src 'unsafe-inline'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

export function toHtml(source: string, title: string) {
  const body = md.renderer.render(analyze(source).tokens, md.options)
  return `<!doctype html>
<html lang="cs">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${articlePolicy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${articleCss}</style>
</head>
<body><article>
${body}</article></body>
</html>`
}

export async function printDocument(source: string, title: string): Promise<void> {
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.style.cssText = 'position:fixed;inset:0;opacity:0;pointer-events:none;border:0'
  frame.srcdoc = toHtml(source, title)
  const error = new Error('Náhled tisku se nepodařilo načíst.')
  let fallback: number | undefined
  const cleanup = () => {
    window.clearTimeout(fallback)
    frame.remove()
  }
  try {
    await new Promise<void>((resolve, reject) => {
      fallback = window.setTimeout(() => reject(error), 30_000)
      frame.onload = () => resolve()
      frame.onerror = () => reject(error)
      document.body.append(frame)
    })
    window.clearTimeout(fallback)
    const preview = frame.contentWindow
    if (!preview || !frame.contentDocument) throw error
    // Some browsers return from print() while the dialog is still open.
    fallback = window.setTimeout(cleanup, 300_000)
    preview.addEventListener('afterprint', cleanup, { once: true })
    preview.print()
  } catch (reason) {
    cleanup()
    throw reason
  }
}
