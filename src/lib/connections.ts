export const providers = [
  {
    name: 'OpenAI',
    url: 'https://api.openai.com/v1',
    model: 'gpt-5.4-mini',
    docs: 'https://developers.openai.com/api/docs/models/gpt-5.4-mini',
  },
  {
    name: 'DeepSeek',
    url: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    docs: 'https://api-docs.deepseek.com/',
  },
  {
    name: 'Gemini',
    url: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-helium',
    docs: 'https://ai.google.dev/gemini-api/docs/openai',
  },
  {
    name: 'OpenRouter',
    url: 'https://openrouter.ai/api/v1',
    model: 'openrouter/auto',
    docs: 'https://openrouter.ai/docs/quickstart',
  },
  {
    name: '本机 Ollama',
    url: 'http://127.0.0.1:11434/v1',
    model: 'qwen3:8b',
    local: true,
    docs: 'https://docs.ollama.com/openai',
  },
  {
    name: 'Anthropic',
    url: 'https://api.anthropic.com/v1',
    model: 'claude-opus-5-6',
    local: true,
    docs: 'https://platform.claude.com/docs/en/api/openai-sdk',
  },
] as const
export function usesTemperature(url: string, model: string) {
  return (
    !/^(?:openai\/)?(?:gpt-5|o\d)/i.test(model.trim()) &&
    !/^https:\/\/api\.anthropic\.com(?:\/|$)/i.test(url.trim())
  )
}
let probe: Promise<boolean> | undefined
export function hasRelay(): Promise<boolean> {
  if (
    typeof location === 'undefined' ||
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    !['localhost', '127.0.0.1'].includes(location.hostname) ||
    location.protocol !== 'http:' ||
    location.pathname.split('/').length !== 2
  )
    return Promise.resolve(false)
  // A static mirror, including one hosted on localhost, never receives a secret.
  probe ??= fetch('./', {
    method: 'HEAD',
    cache: 'no-store',
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(2000),
  })
    .then((r) => r.ok && r.headers.get('X-Hiyori-Relay') === '1')
    .catch(() => false)
  return probe
}
