import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { endpoints } from './endpoints'
import type { ApiResponse, UserInfo } from '../types/api'
import {
  clearAuthState,
  getAccessToken,
  useUserStore,
} from '../stores/useUserStore'

interface RefreshResponse {
  data: { token: string }
}

type RetryableRequest = InternalAxiosRequestConfig & { _authRetry?: boolean; _session?: string }

const client = axios.create({
  baseURL: '',
  timeout: 30000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

function currentSession() {
  return JSON.stringify([useUserStore.getState().sessionVersion, currentOwner()])
}

// Capture the session before yielding, even if a logout follows the API call immediately.
client.interceptors.request.use((config: RetryableRequest) => {
  config._session ??= currentSession()
  if (config._session !== currentSession()) throw new Error('Session changed')
  const token = getAccessToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
}, error => { throw error }, { synchronous: true })

let refreshRequest: { session: string; promise: Promise<string> } | null = null

function currentOwner() {
  const user = useUserStore.getState().userInfo
  return user?.id || user?.user_id || user?.uuid
}

const refreshAccessToken = async () => {
  const session = currentSession()
  if (refreshRequest?.session !== session) {
    const owner = currentOwner()
    const promise = axios
      .post<RefreshResponse>(endpoints.refreshToken, undefined, { withCredentials: true })
      .then(({ data }) => {
        if (!data.data?.token) throw new Error('Refresh response missing access token')
        // A second tab can replace the refresh cookie. Never replay an old account's action under a new subject.
        if (session !== currentSession()) throw new Error('Session changed')
        if (owner) {
          const payload = data.data.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
          if (JSON.parse(atob(payload)).sub !== owner) throw new Error('Account changed')
        }
        useUserStore.getState().setToken(data.data.token)
        return data.data.token
      })
      .finally(() => {
        if (refreshRequest?.session === session) refreshRequest = null
      })
    refreshRequest = { session, promise }
  }
  return refreshRequest.promise
}

let restoreRequest: Promise<void> | null = null
export const restoreSession = () => {
  if (!restoreRequest) {
    const session = currentSession()
    restoreRequest = (async () => {
      try {
        const token = await refreshAccessToken()
        if (session !== currentSession()) return
        const response = await client.get<ApiResponse<UserInfo>>(endpoints.profile)
        if (session !== currentSession()) return
        if (!response.data.data) throw new Error('Session profile unavailable')
        useUserStore.getState().login(token, response.data.data)
      } catch {
        if (session === currentSession()) clearAuthState()
      }
    })().finally(() => { restoreRequest = null })
  }
  return restoreRequest
}

const isPublicAuthEndpoint = (url?: string) =>
  Boolean(url && (url.includes(endpoints.login) || url.includes(endpoints.register)))

const clearAuthAndRedirect = () => {
  clearAuthState()
  if (window.location.pathname !== '/login') {
    window.location.href = '/login'
  }
}

client.interceptors.response.use(
  (response) => {
    if ((response.config as RetryableRequest)._session !== currentSession()) throw new Error('Session changed')
    return response
  },
  async (error: AxiosError) => {
    const request = error.config as RetryableRequest | undefined
    if (!request || request._session !== currentSession()) throw error
    const canRefresh = Boolean(
        !request._authRetry
        && !request.url?.includes(endpoints.refreshToken)
        && !isPublicAuthEndpoint(request.url)
    )

    if (error.response?.status === 401 && canRefresh) {
      request._authRetry = true
      try {
        const token = await refreshAccessToken()
        if (request._session !== currentSession()) throw error
        request.headers.Authorization = `Bearer ${token}`
        return client(request)
      } catch {
        if (request._session === currentSession()) clearAuthAndRedirect()
      }
    } else if (error.response?.status === 401) {
      clearAuthAndRedirect()
    }
    return Promise.reject(error)
  }
)

export const authFetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
  const session = currentSession()
  const buildInit = (token: string | null): RequestInit => {
    const headers = new Headers(init.headers)
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }
    return {
      ...init,
      credentials: init.credentials ?? 'include',
      headers,
    }
  }

  const response = await fetch(input, buildInit(getAccessToken()))
  if (session !== currentSession()) throw new Error('Session changed')
  if (response.status !== 401) {
    return response
  }

  const canRefresh = Boolean(
    !input.includes(endpoints.refreshToken)
    && !isPublicAuthEndpoint(input)
    && !init.signal?.aborted
  )
  if (!canRefresh) {
    if (!init.signal?.aborted) {
      clearAuthAndRedirect()
    }
    return response
  }

  let freshToken: string
  try {
    freshToken = await refreshAccessToken()
  } catch (err) {
    if (!init.signal?.aborted && session === currentSession()) {
      clearAuthAndRedirect()
    }
    throw err
  }

  if (session !== currentSession() || init.signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError')
  }

  const retried = await fetch(input, buildInit(freshToken))
  if (session !== currentSession()) throw new Error('Session changed')
  if (retried.status === 401 && !init.signal?.aborted) {
    clearAuthAndRedirect()
  }
  return retried
}

export default client
