import { Check, Minus, Plus, FileDown, Keyboard, CircleHelp } from 'lucide-react'
import type { Library } from '../lib/library'
import { Choice, IconButton, mod } from './controls'

type Options = Pick<Library, 'font' | 'theme' | 'size' | 'spell' | 'wide' | 'typewriter'>
interface Props {
  lib: Library
  set: (options: Partial<Options>) => void
  backup: () => void
  help: () => void
  keys: () => void
}
export function Preferences({ lib, set, backup, help, keys }: Props) {
  return (
    <div className="settings">
      <h3>Vzhled</h3>
      <div className="themes">
        {(
          [
            ['light', 'Světlý'],
            ['sepia', 'Papír'],
            ['dark', 'Tmavý'],
          ] as const
        ).map(([theme, label]) => (
          <button key={theme} aria-pressed={lib.theme === theme} onClick={() => set({ theme })}>
            <span data-theme={theme}>Aa{lib.theme === theme && <Check />}</span>
            {label}
          </button>
        ))}
      </div>
      <label>
        Písmo
        <select value={lib.font} onChange={(e) => set({ font: e.target.value as Library['font'] })}>
          <option value="serif">Source Serif 4</option>
          <option value="sans">Inter</option>
          <option value="mono">Monospace</option>
        </select>
      </label>
      <div className="size">
        Velikost písma
        <span className="grow" />
        <IconButton
          icon={Minus}
          label="Zmenšit písmo"
          disabled={lib.size <= 14}
          onClick={() => set({ size: lib.size - 1 })}
        />
        <span>{lib.size} px</span>
        <IconButton
          icon={Plus}
          label="Zvětšit písmo"
          disabled={lib.size >= 28}
          onClick={() => set({ size: lib.size + 1 })}
        />
      </div>
      <label>
        Široký sloupec
        <input
          type="checkbox"
          checked={lib.wide}
          onChange={(e) => set({ wide: e.target.checked })}
        />
      </label>
      <label title="Při psaní drží řádek uprostřed obrazovky">
        Režim psacího stroje
        <input
          type="checkbox"
          checked={lib.typewriter}
          onChange={(e) => set({ typewriter: e.target.checked })}
        />
      </label>
      <label>
        Kontrola pravopisu
        <input
          type="checkbox"
          checked={lib.spell}
          onChange={(e) => set({ spell: e.target.checked })}
        />
      </label>
      <hr />
      <Choice label="Zálohovat knihovnu" icon={FileDown} onClick={backup} />
      <Choice label="Klávesové zkratky" icon={Keyboard} onClick={keys} />
      <Choice label="O aplikaci Folio" icon={CircleHelp} onClick={help} />
    </div>
  )
}
const shortcuts = [
  ['Nový dokument', 'Alt + N'],
  ['Otevřít soubor', 'O'],
  ['Uložit na disk', 'S'],
  ['Uložit jako', 'Shift + S'],
  ['Tisk a PDF', 'P'],
  ['Hledat v knihovně', 'K'],
  ['Najít a nahradit', 'F'],
  ['Zdrojový kód', '/'],
  ['Režim soustředění', 'Shift + F'],
  ['Tučné písmo', 'B'],
  ['Kurzíva', 'I'],
  ['Přeškrtnout', 'Shift + X'],
  ['Kód', 'E'],
  ['Odkaz', 'Shift + K'],
  ['Zpět', 'Z'],
  ['Znovu', 'Shift + Z'],
]
export function Shortcuts() {
  return (
    <div className="shortcuts">
      {shortcuts.map(([name, keys]) => (
        <div key={name}>
          {name}
          <kbd>
            {mod} + {keys}
          </kbd>
        </div>
      ))}
    </div>
  )
}
