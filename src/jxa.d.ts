// osascript (JXA) の組み込みと、テスト (Node) で使う module の宣言。
// ObjC ブリッジには公式の型が無いため any とし、境界で core.ts の型に変換する。
declare const $: any
declare const ObjC: any
declare const module: { exports: unknown } | undefined
