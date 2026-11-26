const common = {
  'break the ice': ['打破僵局；活跃气氛', '习语', 'breɪk ði aɪs', 'She told a joke to break the ice.', '布瑞克 泽 艾斯'],
  'look forward to': ['期待；盼望', '动词短语', 'lʊk ˈfɔːrwərd tuː', 'I look forward to hearing from you.', '卢克 佛沃德 图'],
  'take care of': ['照顾；处理', '动词短语', 'teɪk ker əv', 'Can you take care of the plants while I travel?', '忒克 凯尔 呃夫'],
  'give up': ['放弃；戒掉', '动词短语', 'ɡɪv ʌp', 'Don’t give up after one mistake.', '给夫 阿普'],
  'by the way': ['顺便说一下', '短语', 'baɪ ðə weɪ', 'By the way, the meeting starts at nine.', '拜 泽 韦'],
  'good morning': ['早上好', '问候语', 'ɡʊd ˈmɔːrnɪŋ', 'Good morning! Did you sleep well?', '古德 莫宁'],
  'come across': ['偶然遇见；碰到', '动词短语', 'kʌm əˈkrɔːs', 'I came across an old photo in the drawer.', '卡姆 呃克罗斯'],
  'make sense': ['讲得通；有道理', '动词短语', 'meɪk sens', 'Your explanation makes sense now.', '梅克 森斯'],
  'apple': ['苹果', '名词', 'ˈæpəl', 'She cut the apple into thin slices.', '艾珀尔'],
  'hello': ['你好；喂', '感叹词', 'həˈloʊ', 'He said hello to his new neighbor.', '哈喽'],
  'practice': ['练习；实践', '名词 / 动词', 'ˈpræktɪs', 'A little practice every day makes a difference.', '普莱克提斯'],
  'curiosity': ['好奇心；求知欲', '名词', 'ˌkjʊriˈɑːsəti', 'Her curiosity led her to ask another question.', '丘瑞奥瑟提'],
}

const maps = [
  ['tʃ', '奇'], ['dʒ', '吉'], ['aɪ', '艾'], ['eɪ', '诶'], ['ɔɪ', '奥伊'], ['aʊ', '奥'], ['əʊ', '欧'], ['oʊ', '欧'],
  ['ɪə', '伊儿'], ['iə', '伊儿'], ['ɛə', '埃儿'], ['əː', '厄'], ['ɜː', '厄'], ['ɔː', '奥'], ['ɑː', '啊'],
  ['æ', '艾'], ['ʌ', '阿'], ['ə', '呃'], ['ɪ', '伊'], ['ʊ', '乌'], ['ɒ', '奥'], ['ɑ', '啊'], ['ɛ', '埃'],
  ['ɜ', '厄'], ['ɚ', '儿'], ['ɝ', '儿'], ['ɔ', '奥'], ['θ', '斯'], ['ð', '泽'], ['ʃ', '诗'], ['ʒ', '日'], ['ŋ', '昂'],
  ...Object.entries({ p: '普', b: '布', t: '特', d: '德', k: '克', g: '格', 'ɡ': '格', m: '姆', n: '恩', f: '夫', v: '维',
    s: '斯', z: '兹', h: '哈', l: '勒', r: '儿', 'ɹ': '儿', w: '乌', j: '耶', i: '伊', u: '乌', e: '诶', o: '欧', a: '啊' }),
]

function chineseCue(ipa) {
  return ipa.replace(/[ˈˌː.\[\]/]/g, '').trim().split(/\s+/).map(part => {
    let result = ''
    for (let i = 0; i < part.length;) {
      const match = maps.find(([token]) => part.startsWith(token, i))
      if (match) { result += match[1]; i += match[0].length } else i += 1
    }
    return result
  }).join(' ').trim()
}

const tags = { n: '名词', v: '动词', vt: '及物动词', vi: '不及物动词', adj: '形容词', adv: '副词', prep: '介词',
  conj: '连词', pron: '代词', det: '限定词', int: '感叹词', num: '数词', phr: '短语', noun: '名词', verb: '动词',
  adjective: '形容词', adverb: '副词', preposition: '介词', conjunction: '连词', pronoun: '代词', interjection: '感叹词' }

const shards = new Map()
function lookupLocal(key) {
  const bucket = /^[a-z]/.test(key) ? key[0] : '_'
  if (!shards.has(bucket)) {
    shards.set(bucket, fetch(`${import.meta.env.BASE_URL}personal-lexicon/${bucket}.json`)
      .then(res => res.ok ? res.json() : {}).catch(() => { shards.delete(bucket); return {} }))
  }
  return shards.get(bucket).then(words => Object.hasOwn(words, key) ? words[key] : undefined)
}

export async function enrichEntry(entry, online = true) {
  const key = entry.key
  const curated = Object.hasOwn(common, key) ? common[key] : undefined
  if (curated) {
    const [meaning, part, ipa, example, cue] = curated
    return { ...entry, meaning: entry.meaning || meaning, part: entry.part || part, ipa: entry.ipa || ipa,
      example: entry.example || example, cue: entry.cue || cue }
  }

  const local = await lookupLocal(key)
  const [localMeaning, localIPA, localExample] = local ?? []
  let ipa = entry.ipa || localIPA || ''
  let example = entry.example || localExample || ''
  let part = entry.part || [...new Set([...String(localMeaning).matchAll(/(?:^|\s)([a-z]{1,4})\./gi)]
    .map(([, tag]) => Object.hasOwn(tags, tag) ? tags[tag] : '').filter(Boolean))].join(' / ')
  let source = entry.source
  if (online && (!ipa || !example || !part)) {
    try {
      const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(key)}`,
        { signal: AbortSignal.timeout(4000) })
      if (response.ok) {
        const definitions = await response.json()
        const senses = definitions.flatMap(item => item.meanings ?? [])
        ipa ||= definitions.find(item => item.phonetic)?.phonetic || definitions.flatMap(item => item.phonetics ?? []).find(item => item.text)?.text || ''
        part ||= [...new Set(senses.map(item => Object.hasOwn(tags, item.partOfSpeech) ? tags[item.partOfSpeech] : item.partOfSpeech).filter(Boolean))].join(' / ')
        example ||= senses.flatMap(item => item.definitions ?? []).find(item => item.example)?.example || ''
        source = { name: 'Free Dictionary API · Wiktionary', url: `https://en.wiktionary.org/wiki/${encodeURIComponent(key.replace(/ /g, '_'))}` }
      }
    } catch { /* Local entries are still usable when the network is unavailable. */ }
  }
  if (!ipa && key.includes(' ')) {
    const parts = await Promise.all(key.split(' ').map(word => lookupLocal(word)))
    if (parts.every(word => word?.[1])) ipa = parts.map(word => word[1].replace(/[\[\]/]/g, '')).join(' ')
  }
  return { ...entry, meaning: entry.meaning || localMeaning || '', part: part || (key.includes(' ') ? '短语' : ''),
    ipa, example, cue: entry.cue || chineseCue(ipa), source }
}

export function pronounce(term) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return false
  const utterance = new SpeechSynthesisUtterance(term)
  utterance.lang = 'en-US'
  utterance.rate = 0.9
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(utterance)
  return true
}
