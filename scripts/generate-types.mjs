// contracts/*.schema.json から src/generated/*.ts を作る。--check は差分があれば失敗する。
import fs from 'node:fs'
import { compileFromFile } from 'json-schema-to-typescript'

const targets = {
  'contracts/meetings-result.schema.json': 'src/generated/meetings-result.ts',
  'contracts/alfredui-meetings-actions.schema.json': 'src/generated/alfredui-actions.ts',
}
const check = process.argv.includes('--check')

for (const [schema, output] of Object.entries(targets)) {
  const code = await compileFromFile(schema, {
    bannerComment: `// ${schema} から生成。直接編集せず npm run generate を使う。`,
    additionalProperties: false,
    unreachableDefinitions: true,
  })
  if (!check) {
    fs.mkdirSync('src/generated', { recursive: true })
    fs.writeFileSync(output, code)
  } else if (!fs.existsSync(output) || fs.readFileSync(output, 'utf8') !== code) {
    console.error(`${output} が ${schema} と一致しません。npm run generate を実行してください`)
    process.exitCode = 1
  }
}
