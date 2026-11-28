// contracts/ の Schema と fixture、実装の出力が一致することの検証

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { Ajv2020 } from 'ajv/dist/2020.js'
import * as core from '../src/core/index.ts'

const root = path.join(import.meta.dirname, '..')
const contracts = path.join(root, 'contracts')

const readJSON = (file: string) => JSON.parse(fs.readFileSync(path.join(contracts, file), 'utf8'))
const jsonFiles = fs.readdirSync(contracts, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.json'))
const fixtures = (prefix: string) => jsonFiles.filter((f) => f.startsWith(path.join('fixtures', prefix)))

function validator(schemaFile: string) {
  // 必須キーや型を if / then 側で省略する書き方を許可する。未知のキーワードはエラーのまま
  const ajv = new Ajv2020({ allErrors: true, strictTypes: false, strictRequired: false })
  ajv.addFormat('date-time', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/)
  ajv.addFormat('uri', /^[a-z][a-z0-9+.-]*:\S+$/i)
  const validate = ajv.compile(readJSON(schemaFile))
  return {
    accepts(value: unknown, label: string) {
      assert.ok(validate(JSON.parse(JSON.stringify(value))), `${label}: ${ajv.errorsText(validate.errors)}`)
    },
    rejects(value: unknown, label: string) {
      assert.equal(validate(value), false, `${label} は拒否されるべき`)
    },
  }
}

test('contracts の JSON はすべて構文が正しい', () => {
  assert.ok(jsonFiles.length >= 10)
  for (const file of jsonFiles) assert.doesNotThrow(() => readJSON(file), file)
})

test('境界A: fixture と実装の出力が Schema に適合する', () => {
  const schema = validator('meetings-result.schema.json')
  const files = fixtures('meetings-result.')
  assert.equal(files.length, 3)
  for (const file of files) schema.accepts(readJSON(file), file)

  const now = new Date()
  const event = {
    identifier: 'E1',
    title: '定例',
    start: now,
    end: now,
    isAllDay: false,
    isDeclined: false,
    url: 'https://meet.google.com/a',
    location: null,
    notes: null,
    calendar: { id: 'C', title: '仕事', color: null },
  }
  schema.accepts(
    core.fetchMeetings([], now, () => ({ events: [event] })),
    'ok',
  )
  schema.accepts(
    core.fetchMeetings(['--days', '0'], now, () => ({ events: [] })),
    'invalid arguments',
  )
})

test('境界A: Schema は不正な値を拒否する', () => {
  const schema = validator('meetings-result.schema.json')
  const ok = readJSON('fixtures/meetings-result.ok.json')
  schema.rejects({ ...ok, schemaVersion: '2.0' }, '未知の schemaVersion')
  schema.rejects({ ...ok, status: 'partial' }, '未知の status')
  schema.rejects({ ...ok, status: 'error' }, 'status=error で meetings がある')
  const error = { code: 'calendar_fetch_failed', message: 'x' }
  schema.rejects({ ...ok, error }, 'status=ok で error がある')
  const failed = readJSON('fixtures/meetings-result.access-denied.json')
  schema.rejects({ ...failed, error: null }, 'status=error で error が null')
  const { error: _error, ...withoutError } = failed
  schema.rejects(withoutError, 'status=error で error が無い')
  const { meetings: _meetings, ...withoutMeetings } = ok
  schema.rejects(withoutMeetings, 'status=ok で meetings が無い')
  schema.rejects({ ...ok, extra: 1 }, '未知のキー')
})

test('境界B: fixture と実装の出力が Schema に適合する', () => {
  const schema = validator('alfredui-meetings-actions.schema.json')
  const files = fixtures('alfredui-actions.')
  assert.equal(files.length, 5)
  for (const file of files) schema.accepts(readJSON(file), file)

  for (const name of ['ok', 'empty', 'access-denied']) {
    schema.accepts(core.renderActions(readJSON(`fixtures/meetings-result.${name}.json`)), name)
  }
  schema.accepts(core.openURLAction('https://zoom.us/j/1'), 'open')
  schema.accepts(core.openURLAction(''), 'close')
})

test('境界B: Schema は https 以外の URL を拒否する', () => {
  const schema = validator('alfredui-meetings-actions.schema.json')
  schema.rejects({ open: { type: 'url', src: 'http://example.com' }, finish: {} }, 'http')
})
