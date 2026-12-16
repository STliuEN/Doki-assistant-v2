import client from './client'
import { endpoints } from './endpoints'
import type { ApiResponse } from '../types/api'
import type { components } from '../types/openapi.generated'

export type WorkbenchConfig = Required<components['schemas']['WorkbenchConfig']>
export type ModuleId = WorkbenchConfig['home']
export type Workbench = Omit<components['schemas']['WorkbenchResponse'], 'config'> & { config: WorkbenchConfig }

function unpack(response: ApiResponse<Workbench>): Workbench {
  const value = response.data
  if (!value?.config?.order?.includes(value.config.home) ||
      !value.modules?.some(module => module.id === value.config.home && module.route === '/' + module.id)) {
    throw new Error('Invalid workbench response')
  }
  return value
}

export const workbenchApi = {
  async get(signal: AbortSignal) {
    return unpack((await client.get<ApiResponse<Workbench>>(endpoints.workbench, { signal })).data)
  },
  async save(config: WorkbenchConfig) {
    return unpack((await client.put<ApiResponse<Workbench>>(endpoints.workbench, config)).data)
  },
}
