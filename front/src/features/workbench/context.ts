import { createContext, useContext } from 'react'
import type { ModuleId, Workbench, WorkbenchConfig } from '../../api/workbench'

export function enabled(config: WorkbenchConfig, id: ModuleId) {
  return !config.disabled.includes(id) && (id !== 'sessions' || !config.disabled.includes('chat'))
}

export function visible(config: WorkbenchConfig) {
  return config.order.filter(id => enabled(config, id) && !config.hidden.includes(id))
}

export const WorkbenchContext = createContext<(Workbench & {
  owner: string
  save: (config: WorkbenchConfig) => Promise<void>
}) | null>(null)

export function useWorkbench() {
  const value = useContext(WorkbenchContext)
  if (!value) throw new Error('WorkbenchProvider is required')
  return value
}
