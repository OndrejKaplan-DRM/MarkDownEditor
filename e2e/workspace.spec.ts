import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

const app = pathToFileURL(resolve('dist/index.html')).href
const editor = (page: Page) => page.locator('.cm-content')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page) => expect(page.getByText('Uloženo místně')).toBeVisible()

test.beforeEach(async ({ page }) => {
  await page.goto(app)
  await expect(editor(page)).toContainText('Cesta na sever')
})

test.afterEach(async ({ context }) => {
  for (const page of context.pages()) {
    expect((await page.pageErrors()).map((error) => error.message)).toEqual([])
  }
})

test('appearance and spelling preferences apply instantly and survive reload', async ({ page }) => {
  const baseSize = await editor(page).evaluate((node) =>
    parseFloat(getComputedStyle(node).fontSize),
  )
  await button(page, 'Nastavení').click()
  const preferences = page.getByRole('dialog', { name: 'Nastavení' })
  await preferences.getByRole('button', { name: /Tmavý/ }).click()
  await preferences.getByRole('combobox').selectOption('sans')
  await preferences.getByRole('checkbox', { name: 'Kontrola pravopisu' }).check()
  await button(page, 'Zvětšit písmo').click()
  await expect(preferences.getByRole('button', { name: /Tmavý/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.keyboard.press('Escape')
  await expect(preferences).toBeHidden()
  await saved(page)
  await page.reload()
  await expect(button(page, 'Světlý režim')).toBeVisible()
  await expect(editor(page)).toHaveAttribute('spellcheck', 'true')
  await expect(editor(page)).toHaveCSS('font-family', /Inter/)
  await expect(editor(page)).toHaveCSS('font-size', baseSize + 1 + 'px')
})

test('a new draft can be renamed, moved into a new folder, trashed and restored', async ({
  page,
}) => {
  const name = page.getByRole('textbox', { name: 'Název' })
  const folder = 'Vzpomínky'
  const title = 'Slunný den'
  const content = 'V poledne se konečně vyjasnilo.'
  await button(page, 'Nová složka').click()
  await name.fill(folder)
  await name.press('Enter')
  await button(page, 'Nový dokument').click()
  await expect(editor(page)).toBeFocused()
  await page.keyboard.insertText(content)
  await button(page, 'Bez názvu.md').click()
  await button(page, 'Přejmenovat').click()
  await name.fill(title)
  await name.press('Enter')
  await button(page, title + '.md').click()
  await button(page, 'Přesunout do…').click()
  await page.getByRole('dialog').getByRole('button', { name: folder }).click()
  await expect(page.locator('main header')).toContainText(folder)

  await button(page, title + '.md').click()
  await button(page, 'Přesunout do koše').click()
  await expect(editor(page)).not.toContainText(content)
  await saved(page)
  await page.reload()
  await page.getByRole('button', { name: /^Koš/ }).click()
  await button(page, 'Obnovit ' + title + '.md').click()
  await expect(editor(page)).toHaveText(content)
  await expect(page.locator('main header')).toContainText(folder)
  await expect(button(page, title)).toHaveAttribute('aria-current', 'page')
})

test('the outline follows edited headings and focuses the requested line', async ({ page }) => {
  await button(page, 'Nový dokument').click()
  await page.keyboard.insertText('# Úvod\n\n' + 'Odstavec.\n\n'.repeat(60) + '## Závěr')
  await button(page, 'Osnova').click()
  const outline = page.getByRole('navigation', { name: 'Osnova dokumentu' })
  await outline.getByRole('button', { name: 'Úvod' }).click()
  await expect(editor(page)).toBeFocused()
  await expect(editor(page).getByText('# Úvod', { exact: true })).toBeInViewport()
  await outline.getByRole('button', { name: 'Závěr' }).click()
  await expect(editor(page).getByText('## Závěr', { exact: true })).toBeInViewport()
  await page.keyboard.press('End')
  await page.keyboard.insertText(' cesty')
  await expect(outline.getByRole('button', { name: 'Závěr cesty' })).toBeVisible()
})

test('focus mode keeps the keyboard in the document and Escape restores navigation', async ({
  page,
}) => {
  await button(page, 'Nový dokument').click()
  await page.keyboard.press('ControlOrMeta+Shift+KeyF')
  await expect(page.getByRole('complementary')).toBeHidden()
  await expect(editor(page)).toBeFocused()
  await page.keyboard.insertText('Tichá místnost')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('complementary')).toBeVisible()
  await expect(editor(page)).toHaveText('Tichá místnost')
})

test('toolbar commands preserve the selected text and return focus for continued typing', async ({
  page,
}) => {
  await button(page, 'Nový dokument').click()
  await page.keyboard.insertText('Moře')
  await page.keyboard.press('ControlOrMeta+a')
  await button(page, 'Formátování').click()
  await button(page, 'Tučně').click()
  await expect(editor(page)).toBeFocused()
  await expect(editor(page)).toHaveText('**Moře**')
  await page.keyboard.insertText('Jezero')
  await expect(editor(page)).toHaveText('**Jezero**')
  await button(page, 'Formátování').click()
  await expect(editor(page)).toHaveText('Jezero')
  await expect(editor(page).locator('.md-strong')).toHaveText('Jezero')
})

test('find and replace all handles Czech text in a single undo step', async ({ page }) => {
  await button(page, 'Nový dokument').click()
  await page.keyboard.insertText('Dům, strom, dům.')
  await page.keyboard.press('ControlOrMeta+f')
  await page.getByPlaceholder('Najít').fill('dům')
  await page.getByPlaceholder('Nahradit').fill('řeka')
  await button(page, 'Nahradit vše').click()
  await expect(editor(page)).toHaveText('řeka, strom, řeka.')
  await page.keyboard.press('Escape')
  await expect(page.getByPlaceholder('Najít')).toBeHidden()
  await editor(page).focus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(editor(page)).toHaveText('Dům, strom, dům.')
})

test('standalone HTML opens offline with its image, tasks and table', async ({ page, context }) => {
  await button(page, 'Další možnosti').click()
  const downloaded = page.waitForEvent('download')
  await button(page, 'Exportovat HTML').click()
  const file = await downloaded
  expect(file.suggestedFilename()).toBe('Cesta na sever.html')
  const article = await context.newPage()
  const requests: string[] = []
  article.on('request', (request) => requests.push(request.url()))
  await article.setContent(await readFile(await file.path(), 'utf8'))
  await expect(article.getByRole('heading', { level: 1 })).toHaveText('Cesta na sever')
  const image = article.getByRole('img')
  await expect(image).toHaveAttribute('src', /^data:image\//)
  expect(await image.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect(article.getByRole('checkbox', { checked: true })).toBeDisabled()
  await expect(article.getByRole('table')).toBeVisible()
  await expect(article.locator('script')).toHaveCount(0)
  expect(requests.filter((url) => url.startsWith('http'))).toEqual([])
})

test('simultaneous tabs detect a write conflict without discarding either draft', async ({
  page,
  context,
}) => {
  const other = await context.newPage()
  await other.goto(app)
  await expect(editor(other)).toContainText('Cesta na sever')
  await button(page, 'Nový dokument').click()
  await page.keyboard.insertText('První okno')
  await saved(page)
  await button(other, 'Nový dokument').click()
  await other.keyboard.insertText('Druhé okno')
  await expect(other.getByRole('alert')).toContainText('v jiném okně')
  const downloaded = other.waitForEvent('download')
  await other.keyboard.press('ControlOrMeta+s')
  expect(await readFile(await (await downloaded).path(), 'utf8')).toBe('Druhé okno')
  await page.reload()
  await expect(editor(page)).toHaveText('První okno')
})
