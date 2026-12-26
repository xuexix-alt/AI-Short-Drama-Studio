/**
 * 拉取语言模型列表的纯函数：整理接口地址、解析各家 /models 的返回、生成可读错误。
 * 不发请求，方便在 Node 测试里直接验证。
 */

export const MODEL_LIST_TIMEOUT_MS = 20_000

/**
 * 允许用户直接粘贴完整的 /chat/completions 或 /models 地址，统一还原成接口根地址。
 * 不自动补 /v1：有的官方地址（如 DeepSeek）根路径本身就能用，补错反而 404。
 */
export function normalizeModelListBaseUrl(value: string): string {
  const raw = String(value ?? '').trim()
  if (!raw) throw new Error('请先填写 Base URL')
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('请输入完整的 Base URL，例如 https://api.example.com/v1')
  }
  if (url.username || url.password) throw new Error('Base URL 不应包含账号或密码')
  if (url.search || url.hash) {
    throw new Error('Base URL 不应包含查询参数或 # 片段，请填到 /v1 这样的接口根地址')
  }
  const localHttp =
    url.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/i.test(url.hostname)
  if (url.protocol !== 'https:' && !localHttp) {
    throw new Error('远程接口请使用 HTTPS；本机接口可使用 HTTP（localhost / 127.0.0.1）')
  }
  const path = url.pathname
    .replace(/\/+$/, '')
    .replace(/\/(?:chat\/completions|completions|models)$/i, '')
  return url.origin + path
}

/**
 * 优先请求 `${base}/models`。用户只填了域名时，再给 `${base}/v1/models` 一次兜底机会。
 * 只有前一个地址返回 404/405 或非模型列表内容时才会尝试兜底。
 */
export function buildModelListUrls(baseUrl: string): string[] {
  const base = normalizeModelListBaseUrl(baseUrl)
  const urls = [`${base}/models`]
  try {
    const path = new URL(base).pathname.replace(/\/+$/, '')
    if (!path) urls.push(`${base}/v1/models`)
  } catch {
    /* base 已在上一步校验过 */
  }
  return urls
}

function modelIdOf(entry: unknown): string {
  if (typeof entry === 'string') return entry.trim()
  if (!entry || typeof entry !== 'object') return ''
  const obj = entry as Record<string, unknown>
  for (const key of ['id', 'model', 'name', 'modelId', 'model_id']) {
    const value = obj[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

function rowsOf(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload
  if (!payload || typeof payload !== 'object') return []
  const obj = payload as Record<string, unknown>
  if (Array.isArray(obj.data)) return obj.data
  if (Array.isArray(obj.models)) return obj.models
  if (Array.isArray(obj.result)) return obj.result
  if (Array.isArray(obj.list)) return obj.list
  const nested = obj.data && typeof obj.data === 'object'
    ? (obj.data as Record<string, unknown>)
    : obj.models && typeof obj.models === 'object'
      ? (obj.models as Record<string, unknown>)
      : null
  if (!nested) return []
  for (const key of ['models', 'data', 'list', 'items']) {
    if (Array.isArray(nested[key])) return nested[key] as unknown[]
  }
  return []
}

/**
 * 解析常见的模型列表结构：
 *   { object: "list", data: [{ id: "…" }, …] }   OpenAI / DeepSeek / Moonshot …
 *   { models: [{ name: "…" }, …] }                Ollama 等本地服务
 *   [{ id: "…" }] / ["…"]                          少数网关直接返回数组
 */
export function parseModelListPayload(payload: unknown): string[] {
  const seen = new Set<string>()
  const ids: string[] = []
  for (const row of rowsOf(payload)) {
    const id = modelIdOf(row)
    if (!id || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

function cleanDetail(value: string): string {
  return value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)
}

function responseDetail(bodyText: string): string {
  const raw = String(bodyText ?? '').trim()
  if (!raw) return ''
  try {
    const parsed = JSON.parse(raw) as Record<string, any>
    const candidates = [
      parsed?.error?.message,
      parsed?.message,
      typeof parsed?.error === 'string' ? parsed.error : '',
      parsed?.detail,
      parsed?.msg
    ]
    const hit = candidates.find((v) => typeof v === 'string' && v.trim())
    if (hit) return cleanDetail(hit)
  } catch {
    /* 非 JSON 错误页，按纯文本截取 */
  }
  return cleanDetail(raw)
}

export function describeModelListHttpError(status: number, bodyText = ''): string {
  const detail = responseDetail(bodyText)
  const tail = detail ? `：${detail}` : ''
  if (status === 401) return `拉取失败：401 鉴权失败，请检查 API Key 是否属于当前接口${tail}`
  if (status === 403) return `拉取失败：403 没有权限访问模型列表，请确认这个 Key 已开通对应权限${tail}`
  if (status === 404) {
    return '拉取失败：404 接口不存在。请检查 Base URL（多数官方地址形如 https://…/v1），或该服务不提供 /models' +
      tail
  }
  if (status === 405) return `拉取失败：405 该服务不允许查询模型列表，请手动填写模型名${tail}`
  if (status === 429) return '拉取失败：429 请求过于频繁，请稍后再试'
  if (status >= 500) return `拉取失败：服务端返回 ${status}，请稍后再试${tail}`
  return `拉取失败：接口返回 HTTP ${status}${tail}`
}
