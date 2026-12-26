/**
 * 按接入的鉴权设置生成请求头。纯函数，模型列表查询和各类生成接口共用。
 */

export interface AuthHeaderAdapter {
  /** 鉴权头名，默认 Authorization */
  authHeader?: string
  /** 鉴权前缀，默认 Bearer（可设为空串表示原样发送 Key） */
  authPrefix?: string
}

function withAuthSeparator(prefix: string): string {
  const trimmed = prefix.trim()
  if (!trimmed) return ''
  if (/^bearer$/i.test(trimmed)) return 'Bearer '
  if (/^(token|basic)$/i.test(trimmed)) return `${trimmed} `
  return /\s$/.test(prefix) ? prefix : prefix
}

export function buildAuthHeader(
  apiKey: string,
  adapter?: AuthHeaderAdapter
): Record<string, string> {
  let token = (apiKey || '').trim().replace(/^\uFEFF/, '').replace(/^['"]+|['"]+$/g, '')
  token = token.replace(/^bearer\s+/i, '').trim()
  if (!token) return {}
  const name = (adapter?.authHeader || 'Authorization').trim() || 'Authorization'
  const prefix = withAuthSeparator(
    adapter?.authPrefix === undefined || adapter?.authPrefix === null
      ? name.toLowerCase() === 'authorization'
        ? 'Bearer '
        : ''
      : String(adapter.authPrefix)
  )
  const prefixText = prefix && !token.toLowerCase().startsWith(prefix.trim().toLowerCase()) ? prefix : ''
  return { [name]: `${prefixText}${token}` }
}
