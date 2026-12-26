import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  })
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
}

const {
  normalizeModelListBaseUrl,
  buildModelListUrls,
  parseModelListPayload,
  describeModelListHttpError
} = await load('../src/services/ai/modelList.ts')
const { buildAuthHeader } = await load('../src/services/ai/authHeader.ts')

// 模型列表和聊天接口共用同一套鉴权头生成规则。
assert.deepEqual(buildAuthHeader('sk-test'), { Authorization: 'Bearer sk-test' })
assert.deepEqual(buildAuthHeader('Bearer sk-test'), { Authorization: 'Bearer sk-test' })
assert.deepEqual(buildAuthHeader('  "sk-test"  '), { Authorization: 'Bearer sk-test' })
assert.deepEqual(buildAuthHeader('sk-test', { authHeader: 'X-API-Key', authPrefix: '' }), {
  'X-API-Key': 'sk-test'
})
assert.deepEqual(buildAuthHeader('sk-test', { authHeader: 'Authorization', authPrefix: '' }), {
  Authorization: 'sk-test'
})
assert.deepEqual(buildAuthHeader('', {}), {})

// Base URL：保留原始路径，接受误粘贴的完整接口地址，拒绝不安全的远程 HTTP。
assert.equal(normalizeModelListBaseUrl(' https://api.deepseek.com/ '), 'https://api.deepseek.com')
assert.equal(normalizeModelListBaseUrl('https://api.openai.com/v1/'), 'https://api.openai.com/v1')
assert.equal(
  normalizeModelListBaseUrl('https://gateway.example.com/v1/chat/completions/'),
  'https://gateway.example.com/v1'
)
assert.equal(normalizeModelListBaseUrl('https://gateway.example.com/v1/models'), 'https://gateway.example.com/v1')
assert.equal(normalizeModelListBaseUrl('http://localhost:11434/v1'), 'http://localhost:11434/v1')
assert.equal(normalizeModelListBaseUrl('http://127.0.0.1:8080/v1/'), 'http://127.0.0.1:8080/v1')
assert.throws(() => normalizeModelListBaseUrl(''), /Base URL/)
assert.throws(() => normalizeModelListBaseUrl('not-a-url'), /Base URL/)
assert.throws(() => normalizeModelListBaseUrl('http://api.example.com/v1'), /HTTPS/)
assert.throws(() => normalizeModelListBaseUrl('https://test-user:test-password@api.example.com/v1'), /账号或密码/)
assert.throws(() => normalizeModelListBaseUrl('https://api.example.com/v1?api-version=1'), /查询参数/)

// 只填域名时，/models 失败后会再试 /v1/models；已有路径时不乱加 /v1。
assert.deepEqual(buildModelListUrls('https://api.openai.com/v1'), ['https://api.openai.com/v1/models'])
assert.deepEqual(buildModelListUrls('https://api.deepseek.com/'), [
  'https://api.deepseek.com/models',
  'https://api.deepseek.com/v1/models'
])
assert.deepEqual(buildModelListUrls('https://ark.cn-beijing.volces.com/api/v3'), [
  'https://ark.cn-beijing.volces.com/api/v3/models'
])

// 解析常见返回结构并去重、去空白、忽略坏条目。
assert.deepEqual(
  parseModelListPayload({
    object: 'list',
    data: [
      { id: 'deepseek-chat', object: 'model' },
      { id: ' deepseek-reasoner ' },
      { id: 'deepseek-chat' },
      { id: 123 },
      { id: '' },
      null
    ]
  }),
  ['deepseek-chat', 'deepseek-reasoner']
)
assert.deepEqual(
  parseModelListPayload({
    models: [
      { name: 'qwen3:8b', model: 'qwen3:8b' },
      'llama3.2',
      { model: 'glm-4.5' },
      { name: '   ' }
    ]
  }),
  ['qwen3:8b', 'llama3.2', 'glm-4.5']
)
assert.deepEqual(parseModelListPayload([{ id: 'gpt-4o' }, 'gpt-4o-mini', { model: 'o3' }]), [
  'gpt-4o',
  'gpt-4o-mini',
  'o3'
])
assert.deepEqual(parseModelListPayload({ data: { models: [{ id: 'nested-a' }, { id: 'nested-b' }] } }), [
  'nested-a',
  'nested-b'
])
assert.deepEqual(parseModelListPayload({ models: { data: [{ name: 'nested-object-a' }] } }), ['nested-object-a'])
assert.deepEqual(parseModelListPayload(null), [])
assert.deepEqual(parseModelListPayload('ok'), [])
assert.deepEqual(parseModelListPayload({ data: {} }), [])

// 可读的 HTTP 错误，保留上游的关键说明并截断超长内容。
const unauthorized = describeModelListHttpError(
  401,
  JSON.stringify({ error: { message: 'Invalid API key provided.' } })
)
assert.match(unauthorized, /401/)
assert.match(unauthorized, /Invalid API key provided/)
assert.match(describeModelListHttpError(404), /Base URL/)
assert.match(describeModelListHttpError(403), /权限/)
assert.match(describeModelListHttpError(405), /手动填写/)
assert.match(describeModelListHttpError(429), /频繁/)
assert.match(describeModelListHttpError(502, '<html><body>Bad Gateway</body></html>'), /502.*Bad Gateway/)

console.log('通过：语言模型列表的地址整理、多结构解析与错误提示')
