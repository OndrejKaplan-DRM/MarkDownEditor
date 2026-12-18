import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { unzipSync } from 'fflate'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const app = pathToFileURL(resolve('dist/index.html')).href
const editor = (page: Page) => page.locator('.cm-content')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

// Load the artifact with no server, network or pre-existing profile.
test.beforeEach(async ({ page }) => {
  await page.goto(app)
  await expect(editor(page)).toContainText('Cesta na sever')
})

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([])
})

async function replaceDocument(page: Page, text: string) {
  await editor(page).focus()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(text)
}

async function saveMarkdown(page: Page) {
  const downloaded = page.waitForEvent('download')
  await page.keyboard.press('ControlOrMeta+s')
  const download = await downloaded
  expect(download.suggestedFilename()).toMatch(/\.md$/i)
  return readFile(await download.path(), 'utf8')
}

test('the illustration and editor are self-contained offline', async ({ page }) => {
  const image = editor(page).locator('img.md-image')
  await expect(image).toBeVisible()
  await expect
    .poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)
  expect(
    await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map((e) => e.name)
        .filter((url) => !/^(data:|blob:)/.test(url)),
    ),
  ).toEqual([])
  await button(page, 'Zdrojový kód').click()
  await expect(editor(page)).toContainText('# Cesta na sever')
  await expect(image).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+/')
  await expect(image).toBeVisible()
})

test('formatting, undo and redo survive mode switches', async ({ page }) => {
  await replaceDocument(page, 'Žluťoučký kůň')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ControlOrMeta+b')
  await page.keyboard.press('ControlOrMeta+/')
  await expect(editor(page)).toHaveText('**Žluťoučký kůň**')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(editor(page)).toHaveText('Žluťoučký kůň')
  await page.keyboard.press('ControlOrMeta+Shift+KeyZ')
  await expect(editor(page)).toHaveText('**Žluťoučký kůň**')
})

test('checking a task changes the actual Markdown and can be undone', async ({ page }) => {
  const source = '# Trasa\n\n- [ ] Vyrazit\n\nKonec'
  await replaceDocument(page, source)
  const task = editor(page).getByRole('checkbox')
  await task.click()
  await expect(task).toBeChecked()
  expect(await saveMarkdown(page)).toBe(source.replace('[ ]', '[x]'))
  await editor(page).focus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(task).not.toBeChecked()
  expect(await saveMarkdown(page)).toBe(source)
})

test('opening a local document and saving unchanged preserves Unicode and unknown syntax', async ({
  page,
}) => {
  const content =
    '\uFEFF# Záznam\n\n::: poznámka\nα → β\n:::\n\n| A | B |\n|---|---|\n| 1 | 2 |\n'.replaceAll(
      '\n',
      '\r\n',
    )
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.press('ControlOrMeta+o')
  await (
    await chooser
  ).setFiles({ name: 'Záznam.md', mimeType: 'text/markdown', buffer: Buffer.from(content) })
  await expect(editor(page)).toContainText('Záznam')
  await expect(editor(page).getByRole('table')).toBeVisible()
  expect(await saveMarkdown(page)).toBe(content)
  await editor(page).getByRole('cell', { name: '1' }).click()
  await page.keyboard.insertText('9')
  expect(await saveMarkdown(page)).toBe(content.replace('| 1 |', '| 91 |'))
})

test('no remote image loads or HTML execution from untrusted input', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  const content =
    '<script>document.title="unsafe"</script>\n\n![tracking](https://example.org/a.png)\n\nEnd'
  await replaceDocument(page, content)
  await expect(editor(page)).toContainText('End')
  await expect(editor(page).locator('script, img[src^="http"]')).toHaveCount(0)
  await expect(page).not.toHaveTitle('unsafe')
  expect(requests.filter((url) => url.startsWith('http'))).toEqual([])
  expect(await saveMarkdown(page)).toBe(content)
})

test('switching documents via search retains drafts across reloads', async ({ page }) => {
  await replaceDocument(page, '# Můj záznam')
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.insertText('Fotokniha')
  await page.keyboard.press('Enter')
  await expect(editor(page)).toContainText('Dvanáct měsíců')
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.insertText('Cesta na sever')
  await page.keyboard.press('Enter')
  await expect(editor(page)).toContainText('Můj záznam')
  await expect(page.getByText('Uloženo místně')).toBeVisible()
  await page.reload()
  await expect(editor(page)).toContainText('Můj záznam')
})

test('library backup exports separate Markdown files with an embedded illustration', async ({
  page,
}) => {
  await button(page, 'Další možnosti').click()
  const downloaded = page.waitForEvent('download')
  await page.getByText(/Záloh.*knihovn/i).click()
  const file = await downloaded
  expect(file.suggestedFilename()).toMatch(/\.zip$/i)
  const files = unzipSync(await readFile(await file.path()))
  const decode = (name: string) => new TextDecoder().decode(files[name])
  expect(decode('Deník/Cesta na sever.md')).toContain('](data:image/webp;base64,')
  expect(decode('Projekty/Fotokniha.md')).toContain('# Fotokniha')
})

test('editor and controls pass the baseline WCAG A/AA audit', async ({ page }) => {
  await page.evaluate(() => document.fonts.ready)
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    violations.map(({ id, nodes }) => ({
      id,
      nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    })),
  ).toEqual([])
})

test('mobile layout keeps the document editable without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 })
  await expect(editor(page).locator('img.md-image')).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await replaceDocument(page, 'Na cestách')
  await expect(editor(page)).toHaveText('Na cestách')
  const bounds = await editor(page).boundingBox()
  expect(bounds?.width).toBeGreaterThan(270)
  expect(bounds?.width).toBeLessThanOrEqual(375)
})

test('typewriter mode centers the active line after typing', async ({ page }) => {
  await button(page, 'Nastavení').click()
  await page.getByRole('checkbox', { name: 'Režim psacího stroje' }).check()
  await page.keyboard.press('Escape')
  await button(page, 'Nový dokument').click()
  await page.keyboard.insertText('První řádek\n'.repeat(40) + 'Uprostřed')
  const last = editor(page).getByText('Uprostřed')
  await expect(last).toBeInViewport()
  await expect
    .poll(async () => {
      const rect = await last.boundingBox()
      return Math.abs(rect!.y + rect!.height / 2 - 450)
    })
    .toBeLessThan(42)
})

test('printing uses an isolated document with the image and no editor chrome', async ({ page }) => {
  // Observe from the parent because the print document blocks scripts and is
  // destroyed immediately when headless Chromium fires afterprint.
  await page.evaluate(() => {
    document.addEventListener(
      'load',
      (e) => {
        if (!(e.target instanceof HTMLIFrameElement)) return
        const child = e.target.contentWindow!
        child.addEventListener('beforeprint', () => {
          const doc = child.document
          document.body.dataset.printed = JSON.stringify({
            heading: doc.querySelector('article h1')?.textContent,
            images: doc.querySelectorAll('article img').length,
            unwanted: doc.querySelectorAll('script,.cm-editor').length,
          })
        })
      },
      true,
    )
  })
  await page.keyboard.press('ControlOrMeta+p')
  await expect(page.locator('body')).toHaveAttribute(
    'data-printed',
    JSON.stringify({ heading: 'Cesta na sever', images: 1, unwanted: 0 }),
  )
})
