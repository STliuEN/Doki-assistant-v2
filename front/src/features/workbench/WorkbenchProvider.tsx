import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { invalidateMusic, musicChannel } from '../../api/music'
import { authApi } from '../../api/auth'
import { workbenchApi, type ModuleId, type Workbench, type WorkbenchConfig } from '../../api/workbench'
import { clearAuthState } from '../../stores/useUserStore'
import { enabled, WorkbenchContext, useWorkbench } from './context'

export function WorkbenchProvider({ children, owner }: { children: ReactNode; owner: string }) {
  const { t } = useTranslation()
  const [workbench, setWorkbench] = useState<Workbench | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const activeRead = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    activeRead.current = controller
    workbenchApi.get(controller.signal).then(result => {
      if (controller.signal.aborted) return
      setWorkbench(result)
      setFailed(false)
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => controller.abort()
  }, [attempt, owner])

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel(musicChannel)
    channel.onmessage = event => {
      if (event.data === 'workbench') {
        // The music widgets invalidate their own sensitive data. Keep unrelated editors mounted.
        setAttempt(value => value + 1)
      }
    }
    return () => channel.close()
  }, [])

  if (failed && !workbench) return (
    <div className="mx-auto mt-20 max-w-sm space-y-4 text-center text-[var(--color-text)]">
      <p role="alert">{t('workbench.loadFailed')}</p>
      <button className="mr-5 text-[var(--color-accent)]" onClick={() => {
        setFailed(false)
        setAttempt(value => value + 1)
      }}>{t('workbench.retry')}</button>
      <button onClick={() => void authApi.logout().catch(() => {}).finally(clearAuthState)}>{t('nav.logout')}</button>
    </div>
  )
  if (!workbench) return <p role="status" className="p-6">{t('workbench.loading')}</p>

  const save = async (config: WorkbenchConfig) => {
    const saved = await workbenchApi.save(config)
    activeRead.current?.abort()
    setFailed(false)
    setWorkbench(saved)
    if (enabled(workbench.config, 'music') !== enabled(saved.config, 'music')) invalidateMusic('workbench')
  }
  return <WorkbenchContext.Provider value={{ ...workbench, owner, save }}>
    {children}
    {failed && <div role="alert" className="fixed top-3 left-1/2 z-50 flex max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-lg bg-[var(--color-card)] p-3 text-sm shadow">
      {t('workbench.loadFailed')}
      <button className="quiet-action" onClick={() => setAttempt(value => value + 1)}>{t('workbench.retry')}</button>
    </div>}
  </WorkbenchContext.Provider>
}

export function WorkbenchHome() {
  const { config } = useWorkbench()
  return <Navigate replace to={'/' + config.home} />
}

export function ModulePage({ id, children }: { id: ModuleId; children: ReactNode }) {
  const { config } = useWorkbench()
  return enabled(config, id) ? children : <Navigate replace to="/settings" />
}
