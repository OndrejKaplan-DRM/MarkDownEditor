import { parser, GFM } from '@lezer/markdown'
import north from '../assets/sever.webp?inline'

export function resolveImage(src: string): string | undefined {
  if (src === 'folio:sever') return north
  if (/^data:image\/(?:png|webp|gif|jpe?g|avif);base64,[a-z0-9+/]+=*$/i.test(src)) return src
}

/** Expand only real image destinations. Literal snippets and regular links must round-trip. */
export function portableMarkdown(source: string): string {
  if (!source.includes('folio:sever')) return source
  let result = ''
  let start = 0
  parser
    .configure(GFM)
    .parse(source)
    .iterate({
      enter({ name, node }) {
        if (name !== 'Image') return
        const url = node.getChild('URL')
        if (url && source.slice(url.from, url.to) === 'folio:sever') {
          result += source.slice(start, url.from) + north
          start = url.to
        }
      },
    })
  return result + source.slice(start)
}
