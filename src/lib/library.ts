export interface Note {
  id: string
  name: string
  folder: string | null
  text: string
  deleted?: boolean
  crlf?: boolean
  bom?: boolean
}
export interface Folder {
  id: string
  name: string
  closed?: boolean
}
export interface Library {
  notes: Note[]
  folders: Folder[]
  current: string
  theme: 'light' | 'dark' | 'sepia'
  font: 'serif' | 'sans' | 'mono'
  size: number
  wide: boolean
  typewriter: boolean
  spell: boolean
}

export function initialLibrary(): Library {
  return {
    folders: [
      { id: 'diary', name: 'Deník' },
      { id: 'writing', name: 'Projekty', closed: true },
      { id: 'notes', name: 'Poznámky', closed: true },
    ],
    notes: [
      {
        id: 'north',
        folder: 'diary',
        name: 'Cesta na sever.md',
        text: `# Cesta na sever

![Fjord v podvečerním světle](folio:sever)

Na **Lofotech** se v létě úplně nesetmí. Je skoro půlnoc a my sedíme na dřevěném molu, nohy nad vodou, v ruce hrnek kávy. Kolem je takové ticho, že slyším, jak se na druhé straně zálivu někdo směje.

> Některá místa je lepší poprvé vidět z paluby lodi.

## Plán na zítřek

- [x] Zjistit, kdy vyplouvá první trajekt
- [ ] Vystoupat na Reinebringen
- [ ] Koupit v pekárně v Å skořicové šneky

## Za polárním kruhem

Z okna červeného domku je vidět jen voda a hory. Na mapě v kuchyni někdo tužkou zakroužkoval malou pláž a připsal k ní jediné slovo – *Kvalvika*.

| Trasa | Vzdálenost | Čas |
| :--- | ---: | ---: |
| Reine – Å | 10 km | 15 min |
| Å – Fredvang | 37 km | 45 min |

Zítra se tam podíváme.`,
      },
      {
        id: 'morning',
        folder: 'diary',
        name: 'Ranní stránky.md',
        text: `# Ranní stránky

Každý den píšu dvacet minut rukou. Některé dny stačí jediná věta, ke které se chci večer vrátit.

## Dnes

Za oknem na parapetu sedí kos. Ještě jsem ani neotevřel oči a už vím, že prší.`,
      },
      {
        id: 'prague',
        folder: 'diary',
        name: 'Podzim v Praze.md',
        text: `# Podzim v Praze

Z Letné scházím dolů pěšky. Mezi stromy je vidět Vltava, nad ní nízká mlha a z ní vykukuje špička věže.

## Procházky

- Nový Svět a uličky kolem Hradu
- Petřínské sady
- Podél vody z Výtoně až do Braníka`,
      },
      {
        id: 'photo',
        folder: 'writing',
        name: 'Fotokniha.md',
        text: `# Fotokniha

Dvanáct měsíců, dvanáct fotografií. Ke každé krátký příběh.

- [x] Vybrat formát
- [ ] Připravit první nátisk
- [ ] Vybrat papír na obálku`,
      },
      {
        id: 'ideas',
        folder: 'notes',
        name: 'Nápady.md',
        text: `# Nápady

- Napsat dopis, který si přečtu za pět let.
- Zapsat zvuky města před svítáním.
- Vyfotit stejnou ulici ve všech ročních obdobích.`,
      },
      {
        id: 'books',
        folder: null,
        name: 'Čtenářský seznam.md',
        text: `# Čtenářský seznam

## Na cesty

- [x] Karel Čapek – *Cesta na sever*
- [ ] Tove Janssonová – *Kniha léta*
- [ ] Henry David Thoreau – *Walden*`,
      },
      {
        id: 'guide',
        folder: null,
        name: 'Průvodce Folio.md',
        text: `# Průvodce Folio

Folio ukládá rozepsané dokumenty do místní knihovny na tomto zařízení. Před vymazáním dat prohlížeče nebo přesunem na jiný počítač si z nabídky vpravo nahoře stáhněte **zálohu knihovny**. Klávesami **Ctrl + S** uložíte aktuální soubor na disk. Na Macu použijte místo Ctrl klávesu ⌘.

## Pište přímo v dokumentu

Když kliknete do formátovaného textu, objeví se jeho značky. Vyzkoušejte **tučné písmo**, *kurzívu*, ~~škrtnutí~~ nebo \`kód\`. Přepínač **Zdrojový kód** ukáže celý Markdown včetně značek.

## Zkratky

| Akce | Zkratka |
| --- | --- |
| Hledat napříč dokumenty | Ctrl + K |
| Najít a nahradit | Ctrl + F |
| Tučné písmo | Ctrl + B |
| Kurzíva | Ctrl + I |
| Zdrojový kód | Ctrl + / |
| Režim soustředění | Ctrl + Shift + F |

## Obrázky a odkazy

Vložením ze schránky nebo přetažením do textu přidáte obrázek přímo do souboru. Vzdálené obrázky se kvůli soukromí automaticky nestahují. Odkaz otevřete kliknutím s klávesou Ctrl nebo ⌘.

## Úkoly

Kliknutím na čtvereček si úkol odškrtnete.

- [ ] Vytvořit vlastní dokument
- [ ] Uložit kopii na disk`,
      },
    ],
    current: 'north',
    theme: 'light',
    font: 'serif',
    size: 19,
    wide: false,
    typewriter: false,
    spell: false,
  }
}

export function baseName(name: string) {
  return name.replace(/\.(?:md|markdown|mdown|mkd|txt)$/i, '')
}
export function cleanName(input: string) {
  let name = input
    .normalize('NFC')
    .replace(/[<>:"/\\|?*\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
    .trim()
    .replace(/[. ]+$/, '')
  // Keep the extension and leave room for disambiguating suffixes even on
  // filesystems that limit path segments by bytes rather than characters.
  const stem = baseName(name)
  const { read } = new TextEncoder().encodeInto(stem, new Uint8Array(230))
  const short = Array.from(stem.slice(0, read))
    .slice(0, 120)
    .join('')
    .replace(/[. ]+$/, '')
  if (!short) return ''
  name = short + name.slice(stem.length)
  if (/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)) return '_' + name
  return name
}
export function unique(name: string, names: string[]) {
  const suffix = /\.[a-z]+$/i.exec(name)?.[0] ?? ''
  const stem = name.slice(0, name.length - suffix.length)
  const used = new Set(names.map((s) => s.toLowerCase()))
  let next = name
  for (let i = 2; used.has(next.toLowerCase()); i++) next = stem + ' ' + i + suffix
  return next
}
export function updateNote(lib: Library, id: string, change: Partial<Omit<Note, 'id'>>): Library {
  return {
    ...lib,
    notes: lib.notes.map((note) => (note.id === id ? { ...note, ...change } : note)),
  }
}
export function addNote(
  lib: Library,
  folder: string | null,
  name = 'Bez názvu.md',
  source = '',
  id: string = crypto.randomUUID(),
): Library {
  const note: Note = {
    id,
    folder,
    name: unique(
      cleanName(name) || 'Bez názvu.md',
      lib.notes.filter((n) => n.folder === folder).map((n) => n.name),
    ),
    text: source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'),
    crlf: source.includes('\r\n'),
    bom: source.startsWith('\uFEFF'),
  }
  return {
    ...lib,
    notes: [note, ...lib.notes],
    current: id,
    folders: lib.folders.map((f) => (f.id === folder ? { ...f, closed: false } : f)),
  }
}
export function toggleDeleted(lib: Library, id: string): Library {
  const note = lib.notes.find((n) => n.id === id)
  if (!note) return lib
  const next = updateNote(lib, id, { deleted: !note.deleted })
  if (note.deleted)
    return {
      ...next,
      current: id,
      folders: next.folders.map((f) => (f.id === note.folder ? { ...f, closed: false } : f)),
    }
  if (id !== lib.current) return next
  const other = next.notes.find((n) => !n.deleted)
  return other ? { ...next, current: other.id } : addNote(next, null)
}
