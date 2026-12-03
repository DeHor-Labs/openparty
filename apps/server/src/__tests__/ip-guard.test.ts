import { beforeEach, describe, expect, it } from 'vitest'
import {
  IP_WINDOW_MS,
  MAX_WS_OPEN_PER_IP,
  acquireWsSlot,
  clientIp,
  hitIpLimit,
  isBlockedUserAgent,
  releaseWsSlot,
  resetIpGuard,
} from '../ip-guard'

describe('ip-guard', () => {
  beforeEach(() => resetIpGuard())

  it('bloqueia user-agent vazio e de ferramenta de raspagem', () => {
    for (const ua of ['', undefined, 'curl/8.4.0', 'python-requests/2.31', 'Scrapy/2.11', 'Wget/1.21', 'Go-http-client/2.0']) {
      expect(isBlockedUserAgent(ua)).toBe(true)
    }
  })

  it('deixa navegador, Googlebot e robos de IA passarem', () => {
    for (const ua of [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.0)',
    ]) {
      expect(isBlockedUserAgent(ua)).toBe(false)
    }
  })

  it('usa o ultimo item do X-Forwarded-For (o que o proxy anexou)', () => {
    const h = new Headers({ 'x-forwarded-for': '6.6.6.6, 203.0.113.9' })
    expect(clientIp(h, true)).toBe('203.0.113.9')
    expect(clientIp(new Headers(), true)).toBeUndefined()
    // Sem proxy confiavel o cabecalho e ignorado: o cliente poderia forja-lo.
    expect(clientIp(h, false)).toBeUndefined()
  })

  it('limita por IP, devolve Retry-After e reabre depois da janela', () => {
    const t = 1_000_000
    for (let i = 0; i < 5; i++) expect(hitIpLimit('rooms', '1.1.1.1', 5, t)).toBe(0)
    expect(hitIpLimit('rooms', '1.1.1.1', 5, t)).toBeGreaterThan(0)
    expect(hitIpLimit('rooms', '2.2.2.2', 5, t)).toBe(0)
    expect(hitIpLimit('rooms', '1.1.1.1', 5, t + IP_WINDOW_MS + 1)).toBe(0)
  })

  it('limita conexoes abertas por IP e libera a vaga no close', () => {
    for (let i = 0; i < MAX_WS_OPEN_PER_IP; i++) expect(acquireWsSlot('3.3.3.3')).toBe(true)
    expect(acquireWsSlot('3.3.3.3')).toBe(false)
    releaseWsSlot('3.3.3.3')
    expect(acquireWsSlot('3.3.3.3')).toBe(true)
  })
})

describe('mapa de contadores cheio', () => {
  it('recusa chave nova em vez de apagar um contador ativo', async () => {
    const { hitIpLimit, resetIpGuard, IP_WINDOW_MS } = await import('../ip-guard')
    resetIpGuard()
    const now = 1_000_000
    for (let i = 0; i < 10_000; i++) hitIpLimit('rooms', `10.0.${i >> 8}.${i & 255}`, 30, now)
    expect(hitIpLimit('rooms', '192.0.2.1', 30, now)).toBe(IP_WINDOW_MS / 1000)
    // Passada a janela, os expirados saem e a chave nova entra.
    expect(hitIpLimit('rooms', '192.0.2.1', 30, now + IP_WINDOW_MS)).toBe(0)
    resetIpGuard()
  })
})
