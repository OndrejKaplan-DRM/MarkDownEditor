import { expect, test } from 'vitest'
import { portableMarkdown, resolveImage } from '../src/lib/images'

test('expand only actual image URLs when exporting an example', () => {
  const text =
    '[sever](folio:sever)\n\n`![popis](folio:sever)`\n\n~~~md\n![test](folio:sever)\n~~~\n'
  const source = '![fjord](folio:sever)\n\n' + text + '\n![jiný](folio:sever "Norsko")'
  const url = resolveImage('folio:sever')
  expect(portableMarkdown(source)).toBe(
    '![fjord](' + url + ')\n\n' + text + '\n![jiný](' + url + ' "Norsko")',
  )
})
