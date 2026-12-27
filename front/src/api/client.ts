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

type RetryableRequest = InternalAxiosRequestConfig & { _authRetry?: boolean }

const client = axios.create({
  baseURL: '',
  timeout: 30000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

client.interceptors.request.use((config) => {
  const token = getAccessToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let refreshRequest: Promise<string> | null = null

function currentOwner() {
  const user = useUserStore.getState().userInfo
  return user?.id || user?.user_id || user?.uuid
}

const refreshAccessToken = async () => {
  if (!refreshRequest) {
    const owner = currentOwner()
    refreshRequest = axios
      .post<RefreshResponse>(endpoints.refreshToken, undefined, { withCredentials: true })
      .then(({ data }) => {
        if (!data.data?.token) throw new Error('Refresh response missing access token')
        // A second tab can replace the refresh cookie. Never replay an old account's action under a new subject.
        if (owner !== currentOwner()) throw new Error('Account changed')
        if (owner) {
          const payload = data.data.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
          if (JSON.parse(atob(payload)).sub !== owner) throw new Error('Account changed')
        }
        useUserStore.getState().setToken(data.data.token)
        return data.data.token
      })
      .finally(() => {
        refreshRequest = null
      })
  }
  return refreshRequest
}

let restoreRequest: Promise<void> | null = null
export const restoreSession = () => {
  if (!restoreRequest) {
    restoreRequest = (async () => {
      try {
        const token = await refreshAccessToken()
        const response = await client.get<ApiResponse<UserInfo>>(endpoints.profile)
        if (!response.data.data) throw new Error('Session profile unavailable')
        useUserStore.getState().login(token, response.data.data)
      } catch {
        clearAuthState()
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
  (response) => response,
  async (error: AxiosError) => {
    const request = error.config as RetryableRequest | undefined
    const canRefresh = Boolean(
        request
        && !request._authRetry
        && !request.url?.includes(endpoints.refreshToken)
        && !isPublicAuthEndpoint(request.url)
    )

    if (error.response?.status === 401 && canRefresh && request) {
      request._authRetry = true
      try {
        const token = await refreshAccessToken()
        request.headers.Authorization = `Bearer ${token}`
        return client(request)
      } catch {
        clearAuthAndRedirect()
      }
    } else if (error.response?.status === 401) {
      clearAuthAndRedirect()
    }
    return Promise.reject(error)
  }
)

export const authFetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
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
    if (!init.signal?.aborted) {
      clearAuthAndRedirect()
    }
    throw err
  }

  if (init.signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError')
  }

  const retried = await fetch(input, buildInit(freshToken))
  if (retried.status === 401 && !init.signal?.aborted) {
    clearAuthAndRedirect()
  }
  return retried
}

export default client
