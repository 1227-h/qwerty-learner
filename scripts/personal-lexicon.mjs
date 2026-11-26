import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'

const dictionaries = new URL('../public/dicts/', import.meta.url)
const output = new URL('../public/personal-lexicon/', import.meta.url)
const priority = ['CET4_T.json', 'CET6_T.json', 'IELTS_3_T.json']
const filenames = (await readdir(dictionaries)).filter(name => name.endsWith('.json')).sort()
const lexicon = new Map()

for (const filename of [...priority.filter(name => filenames.includes(name)), ...filenames.filter(name => !priority.includes(name))]) {
  const words = JSON.parse((await readFile(new URL(filename, dictionaries), 'utf8')).replace(/^\uFEFF/, ''))
  if (!Array.isArray(words)) continue
  const examples = filename === '4000_Essential_English_Words-sentence.json'
  for (const word of words) {
    if (typeof word?.name !== 'string' || !Array.isArray(word.trans)) continue
    const key = word.name.normalize('NFKC').replace(/[’‘]/g, "'").trim().replace(/\s+/g, ' ').toLowerCase()
    if (key.length > 90 || !/^[a-z0-9][a-z0-9 '.,!?&/()\-]*$/.test(key) || !/[a-z]/.test(key)) continue
    const text = word.trans.filter(x => typeof x === 'string').join('；').trim().slice(0, 1200)
    const translation = /\p{Script=Han}/u.test(text) ? text : ''
    const ipa = (word.usphone || word.ukphone || '').replaceAll("'", 'ˈ').slice(0, 100)
    const entry = lexicon.get(key) ?? ['', '', '']
    entry[0] ||= translation
    entry[1] ||= ipa
    if (examples) entry[2] ||= text
    if (entry.some(Boolean)) lexicon.set(key, entry)
  }
}

await mkdir(output, { recursive: true })
const shards = Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz_'].map(letter => [letter, Object.create(null)]))
for (const [key, entry] of lexicon) shards[/^[a-z]/.test(key) ? key[0] : '_'][key] = entry
await Promise.all(Object.entries(shards).map(([letter, data]) => writeFile(new URL(letter + '.json', output), JSON.stringify(data))))
console.log('Built personal lexicon with ' + lexicon.size + ' entries')
