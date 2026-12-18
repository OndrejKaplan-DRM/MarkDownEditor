# Folio

Český editor Markdownu pro psaní bez připojení. Když do textu napíšete `**slovo**` a posunete kurzor dál, uvidíte **slovo**. Kliknutím dovnitř se značky znovu ukážou. Rozložení, písma a ilustrace jsou součástí aplikace.

![Folio s otevřeným cestovním deníkem, ilustrací fjordu a seznamem úkolů](docs/folio.png)

## První spuštění

- **Přenosná verze** funguje jako jeden soubor HTML. Stáhněte jej na disk a otevřete v moderním prohlížeči. K psaní nepotřebujete server, účet ani Node.js.
- **Desktopová verze** používá systémové dialogy pro otevření a uložení souborů. V Linuxu přidejte balíčku AppImage právo ke spuštění. Aplikaci můžete také spustit přímo ze zdrojového kódu.

V postranním panelu vyberte **Nový dokument**, nebo otevřete vlastní soubor pomocí **Ctrl + O**. Ukázkové dokumenty můžete upravit i odstranit. Kliknutím na název dokumentu otevřete nabídku pro přejmenování, přesun a duplikování.

## Psaní

| Akce | Zkratka |
| --- | --- |
| Hledat v celé knihovně, i bez diakritiky | Ctrl + K |
| Najít a nahradit v dokumentu | Ctrl + F |
| Zdrojový kód | Ctrl + / |
| Režim soustředění | Ctrl + Shift + F |
| Tučné písmo, kurzíva, kód | Ctrl + B, Ctrl + I, Ctrl + E |
| Odkaz | Ctrl + Shift + K |
| Uložit na disk | Ctrl + S |
| Tisk nebo uložení do PDF přes tiskový dialog | Ctrl + P |

Na Macu použijte místo Ctrl klávesu ⌘. V nastavení najdete tři barevné motivy, volbu písma a režim psacího stroje, který při psaní drží řádek uprostřed obrazovky. Osnova se sestavuje z nadpisů. Kliknutí do tabulky otevře odpovídající místo ve zdroji, zaškrtnutí úkolu upraví přímo Markdown.

## Kde jsou dokumenty

**„Uloženo místně“ znamená uložení do knihovny ve vašem profilu.** Knihovna používá IndexedDB. Při smazání dat aplikace, v soukromém režimu nebo při přemístění HTML souboru o ni můžete přijít. Před přechodem na jiné zařízení použijte **Další možnosti → Zálohovat knihovnu**. V archivu ZIP najdete běžné textové soubory včetně koše. Rozbalený soubor otevřete pomocí Ctrl + O.

V prohlížeči Ctrl + S stáhne kopii. Desktop během aktuální relace zapisuje do otevřeného souboru a kontroluje, zda jej mezitím nezměnil jiný program. Po restartu, přejmenování v knihovně nebo při konfliktu nabídne výběr cíle. Přetažením do okna se soubor importuje jako kopie. Nedoporučujeme současně upravovat jednu knihovnu ve více oknech. Při konfliktu Folio zobrazí varování a nabídne zálohu.

## Formáty a omezení

- Otevřít lze soubory UTF-8 do 16 MiB s příponou `.md`, `.markdown`, `.mdown`, `.mkd` či `.txt`. Smíšené konce řádků se sjednotí.
- Obrázek PNG, JPEG, GIF, WebP nebo AVIF do 4 MiB vložíte ze schránky, z nabídky formátování nebo přetažením. Data obrázku jsou přímo v Markdownu. Ukázka používá zkratku `folio:sever`, kterou Folio při exportu nahradí vloženým obrázkem.
- Soukromí zajišťuje místní zpracování bez analytiky. Aplikace sama nestahuje vzdálené obrázky a nečte sousední soubory. Vlastní HTML se nespouští. Export do HTML obsahuje vložené obrázky a vlastní tiskové styly.
- Folio je samostatná implementace inspirovaná Typorou. Podporuje běžný Markdown, úkoly, tabulky a přeškrtnutí. Vzorce LaTeX a diagramy Mermaid zůstávají ve zdrojové podobě. Knihovna má jednu úroveň složek.

## Vývoj a ověření

Doporučené prostředí je Node.js 24 a npm 11. Při první instalaci a stažení Electronu a testovacího prohlížeče potřebujete internet.

```sh
npm ci
npm run dev
```

| Příkaz | Výsledek |
| --- | --- |
| `npm run build` | Typová kontrola a samostatný soubor `dist/index.html` |
| `npm run desktop` | Sestavení a spuštění v Electronu |
| `npm run package:desktop` | Balíček pro aktuální platformu v `release/` |
| `npm run notices` | Přegenerování licencí po změně závislostí |
| `npm run check` | Kontrola licencí, ESLint, TypeScript, sestavení, jednotkové a prohlížečové testy |
| `npm run test:desktop:smoke` | Integrační test sestaveného editoru v Electronu |

```sh
npx playwright install --with-deps chromium --only-shell
npm run check
npm run test:desktop:smoke
npm audit --omit=dev
```

Playwright otevírá přímo sestavené HTML s vypnutou sítí. Testy zahrnují i malou obrazovku, přístupnost přes axe, přepínání zobrazení, historii, konflikt mezi okny a export. Pro Electron se používá oddělený dočasný profil.

Editor používá React, TypeScript a CodeMirror 6. Zobrazení Markdownu tvoří dekorace nad původním textem. HTML pro tisk a export generuje markdown-it. Proces Electronu předává editoru pouze dočasné identifikátory otevřených dokumentů. Přehled závislostí a jejich licencí obsahuje [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
