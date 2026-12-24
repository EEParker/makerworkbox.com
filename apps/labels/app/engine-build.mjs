import { cpSync, readdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { decompress } from 'wawoff2'

cpSync('engine', 'dist/engine', { recursive: true })
cpSync('../scad', 'dist/engine/scad', { recursive: true })
const fonts = {}
for (const font of JSON.parse(readFileSync('src/catalog.json', 'utf8')).fonts) {
  const family = font.toLowerCase().replaceAll(' ', '-')
  const dir = 'node_modules/@fontsource/' + family
  const license = family === 'open-sans-condensed' ? 'OpenSansCondensed-LICENSE.txt' : dir + '/LICENSE'
  appendFileSync('dist/licenses.txt', '\n\n' + family + '\n' + readFileSync(license, 'utf8'))
  fonts[family] = []
  for (const file of readdirSync(dir + '/files')) {
    if (!file.startsWith(family + '-latin-') || !/-latin-\d+-(normal|italic)\.woff2$/.test(file)) continue
    const name = file.replace('.woff2', '.ttf')
    writeFileSync('dist/engine/' + name, await decompress(readFileSync(dir + '/files/' + file)))
    fonts[family].push(name)
  }
  if (!fonts[family].length) throw Error('Missing ' + family)
}
writeFileSync('dist/engine/fonts.json', JSON.stringify(fonts))

// Case links regenerate the saved label without opening or modifying the library.
const { build } = await import('vite')
await build({configFile:false,build:{emptyOutDir:false,lib:{entry:'src/nameplate.ts',formats:['es'],fileName:()=> 'nameplate.js'}}})
