// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { outline, printDocument, stats, toHtml } from '../src/lib/markdown'

function article(source: string, title = 'Folio') {
  return new DOMParser().parseFromString(toHtml(source, title), 'text/html')
}

describe('outline', () => {
  it('retains the original source lines for setext, ATX and quoted headings', () => {
    const source = [
      '**Úvod** do [psaní](#psani)',
      '====================',
      '',
      '> ## Kapitola `2`',
      '~~~markdown',
      '# Ukázka',
      '~~~',
      '### Písek &amp; voda ###',
    ].join('\r\n')
    expect(outline(source)).toEqual([
      { level: 1, line: 1, text: 'Úvod do psaní' },
      { level: 2, line: 4, text: 'Kapitola 2' },
      { level: 3, line: 8, text: 'Písek & voda' },
    ])
  })

  it('does not report headings in code blocks or escaped text', () => {
    expect(outline('    # v kódu\n\n\\# v textu')).toEqual([])
  })
})

describe('statistics', () => {
  it('counts text and code without Markdown punctuation, alt text or URLs', () => {
    const source =
      '# **Loď**\n\n- [x] [Praha](https://example.org)\n\n![A](folio:sever)\n\n~~~\n42\n~~~'
    expect(stats(source)).toEqual({ words: 3, characters: 10, minutes: 1 })
  })

  it('counts Unicode code points after NFC normalization', () => {
    expect(stats('A\u0301 💡')).toEqual({ words: 1, characters: 3, minutes: 1 })
    expect(stats('česko-anglický slovník')).toMatchObject({ words: 2 })
  })

  it('rounds reading time up at 200 words per minute', () => {
    expect(stats('')).toEqual({ words: 0, characters: 0, minutes: 0 })
    expect(stats('slovo '.repeat(200)).minutes).toBe(1)
    expect(stats('slovo '.repeat(201)).minutes).toBe(2)
  })
})

describe('standalone HTML', () => {
  it('includes inline styles and keeps tables, tasks, strikethrough and code', () => {
    const doc = article(
      [
        '| Město | Vlak |',
        '| --- | ---: |',
        '| Oslo | 9:17 |',
        '',
        '- [X] Koupit **lístky**',
        '- [ ] ~~Sbalit~~',
        '- \\[x] Jen text',
        '',
        '[x] Samostatný odstavec',
        '',
        '~~~html',
        '<h1>Ukázka</h1>',
        '~~~',
      ].join('\n'),
    )
    expect(doc.querySelector('style')?.textContent).toContain('@media print')
    expect(doc.querySelector('tbody tr')?.textContent).toContain('9:17')
    expect(doc.querySelectorAll('li input:disabled')).toHaveLength(2)
    expect(doc.querySelectorAll('li input:checked')).toHaveLength(1)
    expect(doc.querySelector('li strong')?.textContent).toBe('lístky')
    expect(doc.querySelector('li s')?.textContent).toBe('Sbalit')
    expect(doc.querySelector('code')?.textContent).toBe('<h1>Ukázka</h1>\n')
    expect(doc.querySelector('h1')).toBeNull()
  })

  it('deduplicates heading fragments and preserves heading links', () => {
    const doc = article('# Úvod\n# Úvod-1\n# Úvod\n\n[Přejít](#úvod)')
    expect([...doc.querySelectorAll('h1')].map((h) => h.id)).toEqual(['úvod', 'úvod-1', 'úvod-2'])
    expect(decodeURIComponent(doc.querySelector('a')!.getAttribute('href')!)).toBe('#úvod')
  })

  it('embeds local images, redacts remote URLs and preserves alternative text', () => {
    const png = 'data:image/png;base64,abc='
    const doc = article(`![Sever](folio:sever) ![Čaj](${png}) ![Vítr](https://tracker.test/pixel)`)
    const images = doc.querySelectorAll('img')
    expect(images).toHaveLength(2)
    expect(images[0].src.startsWith('data:image/webp;base64,')).toBe(true)
    expect(images[0].src.length).toBeGreaterThan(100_000)
    expect(images[1].src).toBe(png)
    expect(doc.body.textContent).toContain('Vítr')
    expect(doc.body.innerHTML).not.toContain('tracker.test')
  })

  it('escapes the title, raw HTML and image attributes and only emits explicit safe links', () => {
    const title = '</title><script>1</script>'
    const doc = article(
      [
        '<script>alert(1)</script><img src=x onerror=alert(1)>',
        '![a" onload="bad](data:image/png;base64,YQ==)',
        '[a](java&#x73;cript:evil) [b](custom:run) [c](//example.com)',
        '[Web](https://example.org) [Pošta](mailto:info@example.org)',
      ].join('\n\n'),
      title,
    )
    expect(doc.title).toBe(title)
    expect(doc.querySelector('script,[onload],[onerror]')).toBeNull()
    expect([...doc.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'))).toEqual([
      'https://example.org',
      'mailto:info@example.org',
    ])
    expect(doc.querySelector('meta[http-equiv]')?.getAttribute('content')).toContain(
      "default-src 'none'",
    )
  })
})

describe('print', () => {
  it('isolates printing from the editor and removes the iframe after printing', async () => {
    const done = printDocument('# Test', 'Zápisník')
    const frame = document.querySelector('iframe')!
    const target = frame.contentWindow!
    const print = vi.spyOn(target, 'print').mockImplementation(() => {})
    expect(frame.srcdoc).toContain('<title>Zápisník</title>')
    frame.dispatchEvent(new Event('load'))
    await done
    expect(print).toHaveBeenCalledOnce()
    target.dispatchEvent(new Event('afterprint'))
    expect(frame.isConnected).toBe(false)
  })

  it('removes failed previews and reports print errors', async () => {
    const done = printDocument('', '')
    const frame = document.querySelector('iframe')!
    vi.spyOn(frame.contentWindow!, 'print').mockImplementation(() => {
      throw new Error('Chyba tisku')
    })
    frame.dispatchEvent(new Event('load'))
    await expect(done).rejects.toThrow('Chyba tisku')
    expect(frame.isConnected).toBe(false)
  })
})
