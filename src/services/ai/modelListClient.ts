/**
 * 向 OpenAI 兼容的语言模型接口查询 GET /models。
 * 桌面端走主进程通道（不受 CORS 限制，支持自定义鉴权头名），Web 版直接 fetch。
 */
import { desktop, isDesktop } from '@/services/desktop'
import type { AdapterConfig } from './adapters'
import { buildAuthHeader } from './authHeader'
import {
  MODEL_LIST_TIMEOUT_MS,
  buildModelListUrls,
  describeModelListHttpError,
  parseModelListPayload
} from './modelList'

export interface ModelListRequest {
  baseUrl: string
  apiKey?: string
  adapter?: AdapterConfig
  timeoutMs?: number
}

export interface ModelListResult {
  models: string[]
  /** 实际返回模型列表的地址，方便诊断 Base URL 是否写对。 */
  url: string
}

type TextResponse = { ok: boolean; status: number; text: string }

function stripRemotePrefix(message: string): string {
  return message
    .replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '')
    .replace(/^Error:\s*/i, '')
    .trim()
}

function networkError(err: unknown, timeoutMs: number): Error {
  const raw = stripRemotePrefix(err instanceof Error ? err.message : String(err ?? ''))
  const seconds = Math.round(timeoutMs / 1000)
  if (/abort|timed?\s*out|超时|ETIMEDOUT/i.test(raw)) {
    return new Error(`拉取失败：请求超时（${seconds} 秒），请检查网络或接口地址。`)
  }
  if (isDesktop()) {
    return new Error(`拉取失败：${raw || '无法连接接口，请检查 Base URL 和网络。'}`)
  }
  return new Error(
    '拉取失败：无法访问这个接口。请检查网络和 Base URL；如果地址正确，可能是浏览器跨域（CORS）限制，桌面版不受此限制。'
  )
}

async function requestModelListText(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<TextResponse> {
  if (isDesktop() && typeof desktop().llmFetch === 'function') {
    const authorization =
      Object.entries(headers).find(([name]) => name.toLowerCase() === 'authorization')?.[1] || ''
    const extraHeaders = Object.fromEntries(
      Object.entries(headers).filter(([name]) => name.toLowerCase() !== 'authorization')
    )
    const res = await desktop().llmFetch({ url, authorization, extraHeaders, timeoutMs })
    return { ok: res.ok, status: res.status, text: String(res.text || '') }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json', ...headers },
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal
    })
    return { ok: resp.ok, status: resp.status, text: await resp.text() }
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchLanguageModelList(req: ModelListRequest): Promise<ModelListResult> {
  const timeoutMs = Math.min(120_000, Math.max(3_000, Number(req.timeoutMs) || MODEL_LIST_TIMEOUT_MS))
  const urls = buildModelListUrls(req.baseUrl)
  const headers = buildAuthHeader(req.apiKey || '', req.adapter)
  let lastError: Error | null = null

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i]
    let res: TextResponse
    try {
      res = await requestModelListText(url, headers, timeoutMs)
    } catch (err) {
      // 连不上主地址时换 /v1 兜底没有意义，直接给出可操作的错误。
      throw networkError(err, timeoutMs)
    }

    if (res.ok) {
      let payload: unknown
      try {
        payload = JSON.parse(res.text)
      } catch {
        lastError = new Error(
          '拉取失败：接口返回的不是 JSON，请检查 Base URL 是否指向 API 根地址（通常以 /v1 结尾）。'
        )
        if (i < urls.length - 1) continue
        throw lastError
      }
      const models = parseModelListPayload(payload)
      if (models.length) return { models, url }
      lastError = new Error(
        '拉取失败：接口可以访问，但返回内容里没有模型 ID。请确认 Base URL 指向兼容 OpenAI 的接口，或手动填写模型名。'
      )
      if (i < urls.length - 1) continue
      throw lastError
    }

    lastError = new Error(describeModelListHttpError(res.status, res.text))
    if ((res.status === 404 || res.status === 405) && i < urls.length - 1) continue
    throw lastError
  }

  throw lastError || new Error('拉取失败：接口没有返回模型列表')
}
