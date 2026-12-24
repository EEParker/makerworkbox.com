import { cpSync, readdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { decompress } from 'wawoff2'

cpSync('engine', 'dist/engine', { recursive: true })
cpSync('../scad', 'dist/engine/scad', { recursive: true })
const fonts = {}
for (const family of ['open-sans', 'open-sans-condensed', 'ubuntu', 'montserrat']) {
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
