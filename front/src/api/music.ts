import client from './client'
import { endpoints } from './endpoints'
import type { ApiResponse } from '../types/api'
import type { components } from '../types/openapi.generated'

export type MusicAccess = components['schemas']['MusicAccess']
export type MusicScope = keyof MusicAccess
export type MusicProject = components['schemas']['MusicProject']
export type MusicResources = components['schemas']['MusicResources']

const base = endpoints.music
const access = base + '/access'

export const musicApi = {
  async access(signal: AbortSignal) {
    return (await client.get<ApiResponse<MusicAccess>>(access, { signal })).data.data
  },
  async grant(scope: MusicScope, token: string) {
    const consent: components['schemas']['MusicConsent'] = { confirmation_token: token }
    return (await client.put<ApiResponse<MusicAccess>>(access + '/' + scope, consent)).data.data
  },
  async revoke(scope: MusicScope) {
    return (await client.delete<ApiResponse<MusicAccess>>(access + '/' + scope)).data.data
  },
  async project(signal: AbortSignal) {
    return (await client.get<ApiResponse<MusicProject>>(base + '/project', { signal })).data.data
  },
  async resources(signal: AbortSignal) {
    return (await client.get<ApiResponse<MusicResources>>(base + '/resources', { signal })).data.data
  },
}

// Only signal invalidation. No user IDs, approvals or snapshots in browser storage.
export const musicChannel = 'doki-music-access'
export function invalidateMusic(event: 'workbench' | 'invalidate') {
  if (typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(musicChannel)
  channel.postMessage(event)
  channel.close()
}
