import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, ChevronLeft, ChevronRight, Keyboard, LogIn, Plus, RotateCcw, Upload, Volume2 } from 'lucide-react'
import { latestAttempts, matchesTerm, parseWordList, readWordList } from './model.mjs'
import { enrichEntry, pronounce } from './lookup.js'
import { supabase, useLibrary } from './useLibrary.js'
import './personal.css'

const editable = [['meaning', '中文释义'], ['part', '词性'], ['ipa', '音标'], ['example', '例句'], ['cue', '中文谐音']]

function WordDetails({ entry }) {
  return <div className="qp-details">
    <p className="qp-meaning">{entry.meaning || '释义待补充'} {entry.part && <small>{entry.part}</small>}</p>
    {entry.ipa && <p className="qp-ipa">{entry.ipa}</p>}
    {entry.example && <p lang="en">{entry.example}</p>}
    {entry.cue && <p className="qp-cue">近似谐音 · {entry.cue}</p>}
    {entry.source && <a href={entry.source.url} target="_blank" rel="noreferrer">{entry.source.name}</a>}
  </div>
}

function Practice({ words, candidates, scope, record, notify }) {
  const [index, setIndex] = useState(0)
  const [value, setValue] = useState('')
  const [result, setResult] = useState('')
  const [hide, setHide] = useState(false)
  const [completed, setCompleted] = useState(0)
  const [queue] = useState(() => candidates.map(word => word.key))
  const entry = words.find(word => word.key === queue[index])
  const input = useRef(null)

  function next() {
    setIndex(old => old + 1)
    setValue('')
    setResult('')
    input.current?.focus()
  }

  function check(event) {
    event.preventDefault()
    if (result === 'correct') { next(); return }
    if (!value.trim()) return
    const correct = matchesTerm(value, entry.term)
    record(entry.key, correct)
    if (correct) setCompleted(old => old + 1)
    setResult(correct ? 'correct' : 'incorrect')
  }

  if (!entry) return <section className="qp-empty">
    <Keyboard aria-hidden="true" />
    <h2>{queue.length ? `完成 ${completed} 项练习` : scope === 'review' ? '没有待复习的错词' : '先添加一个单词或短语'}</h2>
    <p>{queue.length ? '输错的词会留在错词复习，答对后会自动移出。' : '添加词条或导入 TXT，就可以在这里开始打字。'}</p>
    {queue.length > 0 && <button onClick={() => { setIndex(0); setValue(''); setResult(''); setCompleted(0) }}>再练一轮</button>}
  </section>

  return <section className="qp-practice">
    <div className="qp-practice-top"><span>{index + 1} / {queue.length}</span><label><input type="checkbox" checked={hide} onChange={event => setHide(event.target.checked)} /> 听写模式</label></div>
    <progress value={index} max={queue.length} aria-label="练习进度" />
    <div className="qp-prompt">
      <div className="qp-target" lang="en">{hide ? '听发音，拼出单词' : [...entry.term].map((letter, position) =>
        <span key={position} className={position < value.length ? (letter.toLowerCase() === value[position]?.toLowerCase() ? 'qp-good' : 'qp-bad') : ''}>{letter}</span>)}</div>
      <button className="qp-sound" aria-label="播放发音" onClick={() => { if (!pronounce(entry.term)) notify('此浏览器暂不支持发音') }}><Volume2 size={19} /></button>
    </div>
    <WordDetails entry={entry} />
    <form className="qp-type" onSubmit={check}>
      <input ref={input} value={value} onChange={event => { if (result !== 'correct') { setValue(event.target.value); setResult('') } }}
        aria-label="输入英文拼写" placeholder="输入英文拼写" inputMode="text" autoComplete="off" autoCapitalize="none" spellCheck={false}
        readOnly={result === 'correct'} enterKeyHint="go" />
      <button className="qp-primary" type="submit">{result === 'correct' ? '下一项' : '检查拼写'} <ChevronRight size={17} /></button>
    </form>
    <div className="qp-practice-bottom"><span role="status" className={result === 'incorrect' ? 'qp-bad' : 'qp-good'}>{result === 'correct' ? '拼写正确' : result === 'incorrect' ? '拼写有误，已加入错词。可以修改后重试。' : ''}</span>
      <button className="qp-text" onClick={next}>跳过</button></div>
  </section>
}

export default function Personal() {
  const { session, status, library, saveWords, recordAttempt, importGuest, scope } = useLibrary()
  const [mode, setMode] = useState('library')
  const [notice, setNotice] = useState('')
  const [term, setTerm] = useState('')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [draft, setDraft] = useState(null)
  const [revision, setRevision] = useState(0)
  const upload = useRef(null)
  const words = useMemo(() => library.words.map(row => row.entry).filter(entry => !entry.deleted), [library.words])
  const attempts = useMemo(() => latestAttempts(library.attempts), [library.attempts])
  const missed = words.filter(word => attempts.get(word.key)?.correct === false)
  const visible = words.filter(word => `${word.term} ${word.meaning ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()))

  useEffect(() => { setDraft(null); setRevision(old => old + 1) }, [scope])

  async function add(parsed) {
    const seen = new Set(words.map(word => word.key))
    const entries = parsed.entries.filter(entry => !seen.has(entry.key))
    const duplicates = parsed.duplicates + parsed.entries.length - entries.length
    const summary = `${duplicates} 项重复，${parsed.invalid} 行无效`
    if (!entries.length) { setNotice(`没有可添加的词条。${summary}。`); return false }
    if (entries.length > 300) { setNotice('每次最多导入 300 个新词条，请分批导入。'); return false }
    setBusy(true)
    setNotice(`正在为 ${entries.length} 个词条查询内置词库…`)
    try {
      const enriched = []
      for (let offset = 0; offset < entries.length; offset += 8) {
        const batch = await Promise.all(entries.slice(offset, offset + 8).map(entry => enrichEntry(entry)))
        enriched.push(...batch)
        saveWords(batch)
        setNotice(`已保存 ${enriched.length} / ${entries.length} 项，正在补充词条资料…`)
      }
      const missing = enriched.filter(entry => editable.some(([key]) => !entry[key])).length
      setNotice(`已添加 ${enriched.length} 项。${summary}。${missing ? `${missing} 项资料待补充，可打开词条继续查询或编辑。` : ''}`)
      return true
    } catch {
      setNotice('保存失败，请检查浏览器存储后重试。')
      return false
    } finally { setBusy(false) }
  }

  async function handleFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!/\.txt$/i.test(file.name) || file.size > 1024 * 1024) { setNotice('请选择 1 MB 以内的 TXT 文件。'); return }
    try { await add(parseWordList(readWordList(await file.arrayBuffer()))) } catch { setNotice('无法读取文件编码，请保存为 UTF-8 后重试。') }
  }

  async function signIn(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: String(form.get('email')).trim(), password: String(form.get('password')) })
    setBusy(false)
    if (error) { setNotice('登录失败，请检查邮箱、密码与网络。'); return }
    setAuthOpen(false)
    setNotice('登录成功。')
  }

  return <main className="qp-page">
    <header className="qp-header">
      <a className="qp-back" href={window.innerWidth <= 600 ? 'https://github.com/1227-h/qwerty-learner' : import.meta.env.BASE_URL}><ChevronLeft size={17} /> Qwerty Learner</a>
      <div className="qp-account"><span>{status}</span>{supabase && <button onClick={() => setAuthOpen(!authOpen)} disabled={busy}><LogIn size={16} /> {session ? '账户' : '登录'}</button>}</div>
    </header>
    <div className="qp-shell">
      <h1>我的词本</h1>
      {authOpen && <section className="qp-panel qp-auth" aria-label="个人账号">{session ? <>
        <span>{session.user.email}</span><button onClick={() => { importGuest(); setNotice('已将本机访客词条复制到账号。') }}>导入本机访客词条</button>
        <button onClick={async () => { const { error } = await supabase.auth.signOut(); setNotice(error ? '退出失败，请重试。' : '已退出账号。'); if (!error) setAuthOpen(false) }}>退出登录</button>
      </> : <form onSubmit={signIn}>
        <label>邮箱<input name="email" type="email" required autoComplete="username" /></label>
        <label>密码<input name="password" type="password" required autoComplete="current-password" /></label>
        <button className="qp-primary" disabled={busy}>登录</button>
      </form>}</section>}
      <nav className="qp-tabs" aria-label="学习模式">
        {[['library', BookOpen, '词条', words.length], ['practice', Keyboard, '打字练习'], ['review', RotateCcw, '错词复习', missed.length]].map(([id, Icon, label, count]) =>
          <button key={id} className={mode === id ? 'qp-active' : ''} aria-pressed={mode === id} onClick={() => { setMode(id); setDraft(null); setRevision(old => old + 1) }}>
            <Icon size={17} /> {label} {count !== undefined && <small>{count}</small>}
          </button>)}
      </nav>
      <div className="qp-notice" role="status">{notice}</div>
      {mode === 'library' ? <>
        <section className="qp-panel">
          <form className="qp-add" onSubmit={async event => { event.preventDefault(); if (await add(parseWordList(term.replace(/[\n\r\t]/g, ' ')))) setTerm('') }}>
            <label className="qp-sr" htmlFor="qp-term">英文单词或短语</label>
            <input id="qp-term" placeholder="输入英文单词或短语" value={term} onChange={event => setTerm(event.target.value)} maxLength={90} required autoComplete="off" autoCapitalize="none" />
            <button className="qp-primary" disabled={busy}><Plus size={17} /> 添加</button>
            <button type="button" disabled={busy} onClick={() => upload.current.click()}><Upload size={17} /> 导入 TXT</button>
            <input ref={upload} type="file" accept=".txt,text/plain" onChange={handleFile} hidden />
          </form>
          <p className="qp-help">TXT 每行一个单词或短语。可用 Tab 附上已有的中文释义。</p>
          <p className="qp-help">内置词库资料缺失时，网站会向 Free Dictionary API 查询英文词条。</p>
        </section>
        {draft && <form className="qp-panel qp-edit" onSubmit={event => { event.preventDefault(); saveWords([draft]); setDraft(null); setNotice('资料已保存。') }}>
          <h2>{draft.term}</h2>
          {editable.map(([key, label]) => <label key={key}>{label}<input value={draft[key] ?? ''} onChange={event => setDraft({ ...draft, [key]: event.target.value })} maxLength={1500} /></label>)}
          <div className="qp-actions"><button className="qp-primary">保存</button>
            <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { setDraft(await enrichEntry(draft)); } finally { setBusy(false) } }}>继续查询缺失资料</button>
            <button type="button" onClick={() => setDraft(null)}>取消</button></div>
        </form>}
        {words.length ? <section className="qp-words">
          <input type="search" aria-label="搜索个人词本" placeholder="搜索个人词本" value={search} onChange={event => setSearch(event.target.value)} />
          {visible.map(entry => <article key={entry.key} className="qp-word">
            <div><h2 lang="en">{entry.term}</h2><WordDetails entry={entry} /></div>
            <div className="qp-actions"><button className="qp-sound" onClick={() => { if (!pronounce(entry.term)) setNotice('此浏览器暂不支持发音') }} aria-label={`播放 ${entry.term} 的发音`}><Volume2 size={17} /></button>
              <button onClick={() => setDraft({ ...entry })}>编辑</button></div>
          </article>)}
          {!visible.length && <p className="qp-help">没有找到匹配的词条。</p>}
        </section> : <section className="qp-empty"><BookOpen aria-hidden="true" /><h2>词本还是空的</h2><p>试着添加 <span lang="en">curiosity</span> 或 <span lang="en">break the ice</span>。</p><button disabled={busy} onClick={() => add(parseWordList(['apple', 'practice', 'curiosity', 'look forward to', 'break the ice'].join('\n')))}>加入示例词条</button></section>}
      </> : <Practice key={`${scope}:${mode}:${revision}`} words={words} candidates={mode === 'review' ? missed : words}
        scope={mode} record={recordAttempt} notify={setNotice} />}
    </div>
  </main>
}
