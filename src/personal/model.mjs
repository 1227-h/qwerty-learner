export function normalizeTerm(value) {
  return value.normalize('NFKC').replace(/[’‘]/g, "'").trim().replace(/\s+/g, ' ')
}

export function parseWordList(text) {
  const entries = new Map()
  let invalid = 0
  let duplicates = 0
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n|\r/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    const [raw, ...columns] = line.split('\t')
    const term = normalizeTerm(raw)
    if (term.length > 90 || !/^[A-Za-z0-9][A-Za-z0-9 ',.!?&/()\-]*$/.test(term) || !/[A-Za-z]/.test(term)) {
      invalid += 1
      continue
    }
    const key = term.toLowerCase()
    if (entries.has(key)) {
      duplicates += 1
      continue
    }
    entries.set(key, { key, term, meaning: columns.join(' ').trim().slice(0, 1500) })
  }
  return { entries: [...entries.values()], invalid, duplicates }
}

export function readWordList(buffer) {
  const bytes = new Uint8Array(buffer)
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
    : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8'
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('gb18030', { fatal: true }).decode(bytes)
  }
}

export function matchesTerm(value, term) {
  return normalizeTerm(value).toLowerCase() === normalizeTerm(term).toLowerCase()
}

export function latestAttempts(attempts) {
  const byWord = new Map()
  for (const attempt of attempts) {
    const old = byWord.get(attempt.word_key)
    const at = Date.parse(attempt.attempted_at)
    const before = old && Date.parse(old.attempted_at)
    if (!old || at > before || (at === before && attempt.id > old.id)) byWord.set(attempt.word_key, attempt)
  }
  return byWord
}

export function mergeWords(left, right) {
  const byWord = new Map(left.map(row => [row.word_key, row]))
  for (const row of right) {
    const old = byWord.get(row.word_key)
    const time = Date.parse(row.edited_at)
    const oldTime = old && Date.parse(old.edited_at)
    if (!old || time > oldTime || (time === oldTime && row.change_id > old.change_id)) byWord.set(row.word_key, row)
  }
  return [...byWord.values()]
}
