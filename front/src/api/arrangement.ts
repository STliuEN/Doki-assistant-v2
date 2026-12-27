import { getAccessToken } from '../stores/useUserStore'
import type { ApiResponse } from '../types/api'
import type { components } from '../types/openapi.generated'
import { endpoints } from './endpoints'

export type ArrangementPreview = components['schemas']['ArrangementPreview']
export type ArrangementResult = components['schemas']['ArrangementResult']

// A write with an unknown outcome must never be replayed by the refresh interceptor.
export async function executeArrangement(previewId: string, signal: AbortSignal): Promise<ArrangementResult> {
  const token = getAccessToken()
  if (!token) throw new Error('Login required')
  const body: components['schemas']['ArrangementExecution'] = {
    preview_id: previewId, confirm: 'create_isolated_arrangement',
  }
  const response = await fetch(endpoints.music + '/arrangement/execute', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), cache: 'no-store', redirect: 'error', credentials: 'same-origin',
    signal: AbortSignal.any([signal, AbortSignal.timeout(130000)]),
  })
  if (!response.ok) throw new Error('Execution unavailable')
  const { data } = await response.json() as ApiResponse<ArrangementResult>
  if (!data || data.audited !== true || data.scope !== 'isolated_arrangement' || data.cubase_applied !== false
    || !/^[0-9a-f]{16}$/.test(data.run_id)) throw new Error('Invalid receipt')
  return data
}
