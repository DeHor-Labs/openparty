// apps/server/src/ip-guard.ts
//
// Limites por IP para o servico hospedado: criacao de sala, novas conexoes WebSocket e
// conexoes simultaneas. Complementa o rate-limiter.ts (que limita mensagens por conexao).
// Limites folgados: uso normal (varias salas, familia atras do mesmo NAT) nao chega perto.

/** Criacao de sala (POST /rooms): maximo por IP por janela. */
export const MAX_ROOMS_PER_WINDOW = 30
/** Novas conexoes WebSocket: maximo por IP por janela. */
export const MAX_WS_UPGRADES_PER_WINDOW = 90
/** Conexoes WebSocket abertas ao mesmo tempo por IP. */
export const MAX_WS_OPEN_PER_IP = 40
/** Janela dos contadores acima. */
export const IP_WINDOW_MS = 60_000

const MAX_TRACKED_KEYS = 10_000

// Ferramentas de raspagem por user-agent. Navegador, extensao e robos de busca/IA nao casam.
const SCRAPER_UA = /\b(curl|wget|python-requests|python-urllib|scrapy|httrack|go-http-client|libwww-perl|aiohttp|httpx)\b/i

/** True para user-agent vazio ou de ferramenta de raspagem. */
export function isBlockedUserAgent(ua: string | null | undefined): boolean {
  const value = (ua ?? '').trim()
  return value === '' || SCRAPER_UA.test(value)
}

/** True quando o servidor roda atras de um proxy confiavel (TRUST_PROXY=1 no ambiente). */
export const trustsProxy = (): boolean => process.env.TRUST_PROXY === '1'

/**
 * IP do cliente atras do Traefik: ultimo item do X-Forwarded-For (o que o proxy anexou,
 * nao o que o cliente declarou), depois X-Real-Ip. undefined quando nao ha como saber.
 * So vale com proxy confiavel: com a porta exposta direto, o cliente forjaria o cabecalho.
 */
export function clientIp(headers: Headers, trustProxy = trustsProxy()): string | undefined {
  if (!trustProxy) return undefined
  const xff = headers.get('x-forwarded-for')
  if (xff) {
    const last = xff.split(',').pop()?.trim()
    if (last) return last
  }
  return headers.get('x-real-ip')?.trim() || undefined
}

const hits = new Map<string, { count: number; resetAt: number }>()

/**
 * Conta uma ocorrencia de `bucket` para `ip`. Retorna segundos de Retry-After se o limite
 * foi estourado, ou 0 se passou. Janela fixa, em memoria (1 instancia, como o resto do servidor).
 */
export function hitIpLimit(bucket: string, ip: string, max: number, now: number): number {
  const key = `${bucket}:${ip}`
  const entry = hits.get(key)

  if (!entry || now >= entry.resetAt) {
    if (hits.size >= MAX_TRACKED_KEYS) {
      for (const [k, v] of hits) if (now >= v.resetAt) hits.delete(k)
      // Mapa cheio so de contadores ativos: recusa a chave nova em vez de apagar um limite em vigor.
      if (hits.size >= MAX_TRACKED_KEYS) return Math.ceil(IP_WINDOW_MS / 1000)
    }
    hits.set(key, { count: 1, resetAt: now + IP_WINDOW_MS })
    return 0
  }

  entry.count += 1
  return entry.count > max ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) : 0
}

const openByIp = new Map<string, number>()

/** Reserva uma vaga de conexao aberta para o IP. false se ja esta no teto. */
export function acquireWsSlot(ip: string): boolean {
  const open = openByIp.get(ip) ?? 0
  if (open >= MAX_WS_OPEN_PER_IP) return false
  openByIp.set(ip, open + 1)
  return true
}

/** Libera a vaga reservada por acquireWsSlot. */
export function releaseWsSlot(ip: string): void {
  const open = (openByIp.get(ip) ?? 0) - 1
  if (open > 0) openByIp.set(ip, open)
  else openByIp.delete(ip)
}

/** Zera o estado (testes). */
export function resetIpGuard(): void {
  hits.clear()
  openByIp.clear()
}
