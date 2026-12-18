import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'

const root = join(import.meta.dirname, '..')
const target = join(root, 'THIRD_PARTY_NOTICES.md')
const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
const { packages } = JSON.parse(read(join(root, 'package-lock.json')))

// The distributed Source Serif 4 WOFF2 files carry this copyright in nameID 0.
// The npm package's LICENSE identifies Google only, so preserve both notices.
const additional = new Map([
  [
    '@fontsource-variable/source-serif-4',
    '© 2014 - 2021 Adobe Systems Incorporated (http://www.adobe.com/), with Reserved Font Name ‘Source’.',
  ],
])

function notice(directory, name) {
  const files = readdirSync(directory)
    .filter((file) => /^(?:licen[cs]e|copying|notice|copyright)(?:[.-].*)?$/i.test(file))
    .sort()
  if (!files.some((file) => /^(?:licen[cs]e|copying)/i.test(file))) {
    throw new Error(`Missing license file for ${name}. Check the installed package.`)
  }
  const texts = files.map((file) =>
    read(join(directory, file))
      .replace(/[ \t]+$/gm, '')
      .trim(),
  )
  if (texts.some((text) => !text)) throw new Error(`Empty notice for ${name}`)
  return [additional.get(name), ...texts].filter(Boolean).join('\n\n')
}

// Include all non-dev packages, even if a particular build tree-shakes them.
// Only deduplicate identical full texts, never notices with different authors.
const groups = new Map()
for (const path of Object.keys(packages).sort()) {
  const entry = packages[path]
  if (!path || entry.dev) continue
  const directory = join(root, path)
  const { name, version } = JSON.parse(read(join(directory, 'package.json')))
  if (version !== entry.version) throw new Error(`Run npm ci to install ${name}@${entry.version}`)
  const text = notice(directory, name)
  const group = groups.get(text) ?? { license: entry.license, packages: [] }
  group.packages.push({ name, version })
  groups.set(text, group)
}

const sections = [
  '# Folio – licence třetích stran',
  'Přehled obsahuje přímé i nepřímé produkční závislosti a jejich licenční podmínky. ' +
    'Licence prostředí Electron a jeho součástí najdete také v balíčku desktopové aplikace.',
  'Tento soubor generuje `node scripts/notices.mjs` podle `package-lock.json` a nainstalovaných balíčků.',
]
for (const [text, group] of groups) {
  const names = group.packages.map((pkg) => pkg.name)
  const scope = names[0].split('/')[0]
  const heading =
    names.length > 1 && names.every((name) => name.startsWith(scope + '/'))
      ? scope
      : names.join(', ')
  sections.push(
    `## ${heading} · ${group.license}`,
    group.packages.map(({ name, version }) => '- `' + name + '@' + version + '`').join('\n'),
    '```text\n' + text + '\n```',
  )
}

const output = sections.join('\n\n') + '\n'
if (process.argv.includes('--check')) {
  if (read(target) !== output)
    throw new Error('Refresh THIRD_PARTY_NOTICES.md with node scripts/notices.mjs')
} else {
  writeFileSync(target, output)
}
