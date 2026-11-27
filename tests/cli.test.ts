// 実際の osascript で scripts/meetings を起動する (カレンダーは読まない)
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const script = path.join(import.meta.dirname, '../workflow/meetings.alfredui/scripts/meetings')
const options = { skip: process.platform !== 'darwin' && 'osascript は macOS のみ', timeout: 60000 }

function run(args: string[], cwd?: string) {
  const { status, stdout, stderr } = spawnSync(script, args, { encoding: 'utf8', cwd, timeout: 30000 })
  return { status, stdout, stderr }
}

test('open-url: https の URL は open + finish', options, () => {
  const { status, stdout, stderr } = run(['open-url', 'https://meet.google.com/a?x=1&y=%20'])
  assert.equal(status, 0, stderr)
  assert.deepEqual(JSON.parse(stdout),
    { open: { type: 'url', src: 'https://meet.google.com/a?x=1&y=%20' }, finish: {} })
})

test('open-url: 引数なしは閉じるだけ', options, () => {
  const { status, stdout, stderr } = run(['open-url'])
  assert.equal(status, 0, stderr)
  assert.deepEqual(JSON.parse(stdout), { finish: {} })
})

test('相対パスで起動しても core.js を読み込める (Alfred UI と同じ形)', options, () => {
  const uiRoot = path.join(import.meta.dirname, '../workflow/meetings.alfredui')
  const { status, stdout, stderr } = spawnSync('scripts/meetings', ['open-url', ''], { encoding: 'utf8', cwd: uiRoot })
  assert.equal(status, 0, stderr)
  assert.deepEqual(JSON.parse(stdout), { finish: {} })
})

test('fetch: 引数エラーは JSON を出して終了コード 1', options, () => {
  const { status, stdout, stderr } = run(['fetch', '--days', '99'])
  assert.equal(status, 1, stderr)
  assert.equal(JSON.parse(stdout).error.code, 'invalid_arguments')
})

test('ui-actions: エラーでも終了コード 0 で placeholder を返す', options, () => {
  const { status, stdout, stderr } = run(['ui-actions', '--days', '99'])
  assert.equal(status, 0, stderr)
  assert.equal(JSON.parse(stdout).update.ids.meetingsView.placeholder, '引数が不正です')
  assert.match(stderr, /invalid_arguments/)
})

test('コマンドなしは使い方を表示して終了コード 2', options, () => {
  const { status, stdout, stderr } = run([])
  assert.equal(status, 2)
  assert.equal(stdout, '')
  assert.match(stderr, /usage:/)
})
