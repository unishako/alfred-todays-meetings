// Alfred UI とターミナルから呼ばれる入口。esbuild で 1 ファイルにまとめて scripts/meetings を作る。
//   meetings fetch      [--from YYYY-MM-DD] [--days 1..14]  → 境界A (MeetingsResult)
//   meetings ui-actions [--from YYYY-MM-DD] [--days 1..14]  → 境界B (UpdateMeetings)
//   meetings open-url   <url>                               → 境界B (OpenMeeting / CloseUI)
import { fetchMeetings, openURLAction, renderActions } from './core/index.ts'
import { eventKitSource } from './jxa/eventkit.ts'

ObjC.import('stdlib')

function write(handle: NSFileHandle, line: string): void {
  handle.writeData($(`${line}\n`).dataUsingEncoding($.NSUTF8StringEncoding))
}

const output = (value: unknown) => write($.NSFileHandle.fileHandleWithStandardOutput, JSON.stringify(value))
const log = (line: string) => write($.NSFileHandle.fileHandleWithStandardError, line)

export function run(argv: string[]): void {
  const [command, ...args] = argv
  const fetch = () => fetchMeetings(args, new Date(), eventKitSource)

  switch (command) {
    case 'fetch': {
      const result = fetch()
      output(result)
      if (result.status === 'error') $.exit(1)
      break
    }
    case 'ui-actions': {
      const result = fetch()
      if (result.status === 'error') log(`${result.error.code}: ${result.error.message}`)
      output(renderActions(result))
      break
    }
    case 'open-url':
      output(openURLAction(args[0]))
      break
    default:
      log(
        [
          'usage:',
          '  meetings fetch [--from YYYY-MM-DD] [--days 1..14]',
          '  meetings ui-actions [--from YYYY-MM-DD] [--days 1..14]',
          '  meetings open-url <url>',
        ].join('\n'),
      )
      $.exit(2)
  }
}
