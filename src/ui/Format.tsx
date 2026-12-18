import {
  Bold,
  Italic,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  Pilcrow,
  List,
  ListOrdered,
  ListChecks,
  Quote,
  Link,
  Image,
  Table,
  Code,
  SquareCode,
  Minus,
  type LucideIcon,
} from 'lucide-react'
import type { FormatAction } from '../editor/commands'
import { IconButton, mod } from './controls'

const types: [FormatAction, LucideIcon, string, string?][][] = [
  [
    ['bold', Bold, 'Tučně', mod + ' + B'],
    ['italic', Italic, 'Kurzíva', mod + ' + I'],
    ['strike', Strikethrough, 'Přeškrtnout', mod + ' + Shift + X'],
    ['code', Code, 'Kód', mod + ' + E'],
    ['link', Link, 'Odkaz', mod + ' + Shift + K'],
  ],
  [
    ['paragraph', Pilcrow, 'Odstavec'],
    ['h1', Heading1, 'Nadpis 1'],
    ['h2', Heading2, 'Nadpis 2'],
    ['h3', Heading3, 'Nadpis 3'],
    ['quote', Quote, 'Citace'],
  ],
  [
    ['bullet', List, 'Odrážky'],
    ['ordered', ListOrdered, 'Číslování'],
    ['task', ListChecks, 'Úkoly'],
    ['table', Table, 'Tabulka'],
    ['rule', Minus, 'Oddělovač'],
  ],
  [
    ['image', Image, 'Vložit obrázek'],
    ['fence', SquareCode, 'Blok kódu'],
  ],
]
export function Format({
  run,
  inline = false,
}: {
  run: (action: FormatAction) => void
  inline?: boolean
}) {
  return (
    <div className="formats" role="group" aria-label="Formát textu">
      {types.slice(0, inline ? 1 : types.length).map((group) => (
        <div key={group[0][0]}>
          {group.map(([action, icon, label, shortcut]) => (
            <IconButton
              key={action}
              icon={icon}
              label={label}
              shortcut={shortcut}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run(action)}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
