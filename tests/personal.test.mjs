import assert from 'node:assert/strict'
import test from 'node:test'
import { latestAttempts, matchesTerm, mergeWords, parseWordList, readWordList } from '../src/personal/model.mjs'

test('TXT parsing supports phrases, supplied meanings, duplicates and BOM', () => {
  const parsed = parseWordList('\uFEFF# sample\r\nLook forward to\t期待\nAPPLE\napple\n中')
  assert.deepEqual(parsed, {
    entries: [{ term: 'Look forward to', key: 'look forward to', meaning: '期待' }, { term: 'APPLE', key: 'apple', meaning: '' }],
    invalid: 1, duplicates: 1,
  })
  assert.equal(readWordList(Uint8Array.of(255, 254, 104, 0, 105, 0).buffer), 'hi')
})

test('phrase spelling accepts typography and casing without accepting misspellings', () => {
  assert.equal(matchesTerm('  DON’T    GIVE UP ', "don't give up"), true)
  assert.equal(matchesTerm('brek the ice', 'break the ice'), false)
})

test('latest review answer is determined across timestamp formats', () => {
  const answers = [
    { id: '1', word_key: 'apple', attempted_at: '2026-11-25T00:00:00Z', correct: false },
    { id: '2', word_key: 'apple', attempted_at: '2026-11-25T00:00:00.999+00:00', correct: true },
  ]
  assert.equal(latestAttempts(answers).get('apple').correct, true)
})

test('sync combines independent additions and rejects stale edits', () => {
  const newer = { word_key: 'apple', edited_at: '2026-11-24T01:00:00Z', change_id: '1', entry: { meaning: '苹果' } }
  const older = { ...newer, edited_at: '2026-11-23T01:00:00+00:00', change_id: '2' }
  const other = { ...newer, word_key: 'practice' }
  assert.deepEqual(mergeWords([newer], [older, other]), [newer, other])
})
