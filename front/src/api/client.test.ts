import axios, { type AxiosAdapter } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import client, { authFetch, restoreSession } from './client'
import { knowledgeApi } from './knowledge'
import { translateApi } from './translate'
import { useUserStore } from '../stores/useUserStore'

const originalAdapter = client.defaults.adapter

const unauthorized = (config: Parameters<AxiosAdapter>[0]) =>
  Promise.reject({ config, response: { status: 401 } })

describe('authentication response handling', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/login')
    localStorage.clear()
    useUserStore.setState({
      token: 'expired-access',
      userInfo: null,
      isLogin: true,
      userBio: 'private bio',
    })
  })

  afterEach(() => {
    client.defaults.adapter = originalAdapter
    vi.restoreAllMocks()
  })

  it('deduplicates concurrent refreshes and retries both requests', async () => {
    const retriedAuthorizations: string[] = []
    client.defaults.adapter = (async (config) => {
      const authorization = String(config.headers?.Authorization || '')
      if (authorization !== 'Bearer fresh-access') return unauthorized(config)
      retriedAuthorizations.push(authorization)
      return {
        data: { ok: true },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }) as AxiosAdapter
    const refresh = vi.spyOn(axios, 'post').mockResolvedValue({
      data: { data: { token: 'fresh-access' } },
    })

    const responses = await Promise.all([
      client.get('/protected/one'),
      client.get('/protected/two'),
    ])

    expect(responses.map((response) => response.status)).toEqual([200, 200])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(retriedAuthorizations).toEqual(['Bearer fresh-access', 'Bearer fresh-access'])
    expect(useUserStore.getState().token).toBe('fresh-access')
    expect(useUserStore.getState()).not.toHaveProperty('refreshToken')
  })

  it('never replays a music action with another account’s refreshed token', async () => {
    useUserStore.getState().setUserInfo({ id: 'alice', username: 'a', email: 'a@test.invalid' })
    const adapter = vi.fn(unauthorized)
    client.defaults.adapter = adapter
    const token = 'header.' + btoa(JSON.stringify({ sub: 'bob' })) + '.signature'
    vi.spyOn(axios, 'post').mockResolvedValue({ data: { data: { token } } })
    await expect(client.delete('/api/music/access/project')).rejects.toBeDefined()
    expect(adapter).toHaveBeenCalledTimes(1)
    expect(useUserStore.getState().isLogin).toBe(false)
  })

  it.each(['axios', 'fetch'])('discards late %s 401s without refreshing or signing out the new account', async kind => {
    useUserStore.getState().login('first', { id: 'alice', username: 'a', email: 'a@test.invalid' })
    const started = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const refresh = vi.spyOn(axios, 'post').mockRejectedValue(new Error('unexpected refresh'))
    const delay = async () => {
      started.resolve()
      await release.promise
    }
    client.defaults.adapter = async config => {
      await delay()
      return unauthorized(config)
    }
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      await delay()
      return new Response(null, { status: 401 })
    })
    const pending = kind === 'axios'
      ? client.put('/protected', { title: 'draft' })
      : authFetch('/protected', { method: 'POST', body: 'draft' })
    await started.promise
    useUserStore.getState().login('second', { id: 'bob', username: 'b', email: 'b@test.invalid' })
    release.resolve()
    await expect(pending).rejects.toBeDefined()
    expect(refresh).not.toHaveBeenCalled()
    expect(useUserStore.getState().token).toBe('second')
  })

  it('discards an outstanding refresh after logout and re-login even with the same account', async () => {
    const user = { id: 'alice', username: 'a', email: 'a@test.invalid' }
    useUserStore.getState().login('first', user)
    const adapter = vi.fn(unauthorized)
    client.defaults.adapter = adapter
    vi.spyOn(axios, 'post').mockImplementation(async () => {
      useUserStore.getState().logout()
      useUserStore.getState().login('second', user)
      const token = 'header.' + btoa(JSON.stringify({ sub: user.id })) + '.signature'
      return { data: { data: { token } } }
    })
    await expect(client.delete('/protected')).rejects.toBeDefined()
    expect(adapter).toHaveBeenCalledTimes(1)
    expect(useUserStore.getState().token).toBe('second')
  })

  it('clears the complete auth state when refresh fails', async () => {
    client.defaults.adapter = (async (config) => unauthorized(config)) as AxiosAdapter
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('revocation store unavailable'))

    await expect(client.get('/protected')).rejects.toBeDefined()

    expect(useUserStore.getState()).toMatchObject({
      token: '',
      userInfo: null,
      isLogin: false,
      userBio: '',
    })
  })

  it('restores a refreshed page from the cookie and authoritative profile once', async () => {
    useUserStore.getState().logout()
    const refresh = vi.spyOn(axios, 'post').mockResolvedValue({ data: { data: { token: 'restored' } } })
    client.defaults.adapter = (async (config) => {
      expect(config.headers.Authorization).toBe('Bearer restored')
      return { data: { data: { id: 'owner', username: 'local' } }, status: 200, statusText: 'OK', headers: {}, config }
    }) as AxiosAdapter
    await Promise.all([restoreSession(), restoreSession()])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(useUserStore.getState()).toMatchObject({ isLogin: true, token: 'restored', userInfo: { id: 'owner' } })
    expect(localStorage.length).toBe(0)
  })

  it('authFetch refreshes once on 401 and retries with the new bearer token', async () => {
    const refresh = vi.spyOn(axios, 'post').mockResolvedValue({ data: { data: { token: 'fresh-stream-token' } } })
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const headers = new Headers(init?.headers)
      if (headers.get('Authorization') !== 'Bearer fresh-stream-token') {
        return new Response('Unauthorized', { status: 401 })
      }
      return new Response('pdf-bytes', { status: 200 })
    })

    const blob = await knowledgeApi.downloadSource('guide.pdf')
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(blob.size).toBe('pdf-bytes'.length)
    expect(blob.type).toContain('text/plain')
  })

  it('authFetch does not retry or redirect when signal is aborted before/during refresh', async () => {
    const controller = new AbortController()
    const refresh = vi.spyOn(axios, 'post').mockImplementation(async () => {
      controller.abort()
      return { data: { data: { token: 'late-token' } } }
    })
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Unauthorized', { status: 401 }))

    await expect(authFetch('/protected/stream', { method: 'POST', signal: controller.signal })).rejects.toThrow()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(useUserStore.getState().isLogin).toBe(true)
  })

  it.each([
    ['', '翻译连接中断'],
    ['data: {"type":"done","event":"translation.failed"}\n\n', '翻译结束事件无效'],
    ['data: {"type":"error","event":"translation.failed","content":"offline"}\n\n', 'offline'],
    ['data: malformed\n\n', '翻译数据格式错误'],
  ])('rejects incomplete translation streams (%s)', async (tail, message) => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('data: {"type":"response","content":"partial"}\n\n' + tail))
    const onDone = vi.fn()
    await expect(translateApi.streamDialogue(
      { language_a: 'zh', language_b: 'en', text: '你好' }, { onChunk: vi.fn(), onDone },
    )).rejects.toThrow(message)
    expect(onDone).not.toHaveBeenCalled()
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body)).event).toBe('translation.requested')
  })

  it('translateApi.streamDialogue parses incremental SSE chunks via authFetch', async () => {
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(ctrl) {
        ctrl.enqueue(encoder.encode('data: {"type":"response","content":"Hel"}\n'))
        ctrl.enqueue(encoder.encode('data: {"type":"response","content":"lo"}\ndata: {"type":"done","event":"translation.completed"}\n'))
        ctrl.close()
      },
    })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(stream, { status: 200 }))

    const chunks: string[] = []
    let doneCalled = false
    await translateApi.streamDialogue(
      { language_a: 'zh', language_b: 'en', text: '你好', fast_mode: true },
      {
        onChunk: (c) => chunks.push(c),
        onDone: () => { doneCalled = true },
      }
    )

    expect(chunks.join('')).toBe('Hello')
    expect(doneCalled).toBe(true)
  })
})
