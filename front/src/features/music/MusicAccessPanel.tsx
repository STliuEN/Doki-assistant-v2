import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AudioLines, Cpu, RefreshCw } from 'lucide-react'
import { invalidateMusic, musicApi, musicChannel, type MusicAccess, type MusicScope } from '../../api/music'
import { enabled, useWorkbench } from '../workbench/context'
import { ProjectView, ResourcesView } from './Snapshots'

const card = 'panel min-w-0 p-4 sm:p-6'
const action = 'primary-action mt-2 disabled:opacity-50'
const muted = 'text-xs leading-5 text-[var(--color-text-secondary)]'

export default function MusicAccessPanel({ settings = false }: { settings?: boolean }) {
  const { t } = useTranslation()
  const { owner, config } = useWorkbench()
  const broadcast = useRef<BroadcastChannel | null>(null)
  const [generation, setGeneration] = useState(0)

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel(musicChannel)
    broadcast.current = channel
    channel.onmessage = () => setGeneration(value => value + 1)
    return () => {
      broadcast.current = null
      channel.close()
    }
  }, [])

  useEffect(() => {
    function recheck() {
      if (document.visibilityState === 'visible') setGeneration(value => value + 1)
    }
    document.addEventListener('visibilitychange', recheck)
    window.addEventListener('pageshow', recheck)
    return () => {
      document.removeEventListener('visibilitychange', recheck)
      window.removeEventListener('pageshow', recheck)
    }
  }, [])

  function notify() {
    if (broadcast.current) broadcast.current.postMessage('invalidate')
    else invalidateMusic('invalidate')
  }

  const active = enabled(config, 'music')
  return (
    <section className={settings ? card + ' space-y-4 text-sm text-[var(--color-text)]' : 'space-y-5'}>
      {settings && <h2 className="text-base font-semibold">{t('music.access')}</h2>}
      <p className={muted}>{t(active ? 'music.info' : 'music.disabled')}</p>
      {active && <Permissions key={owner + ':' + generation} settings={settings} notify={notify} retry={() => setGeneration(value => value + 1)} />}
    </section>
  )
}

function Permissions({ settings, retry, notify }: { settings: boolean; retry: () => void; notify: () => void }) {
  const { t } = useTranslation()
  const [access, setAccess] = useState<MusicAccess>()
  const [busy, setBusy] = useState<MusicScope>()
  const [issue, setIssue] = useState<MusicScope>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    musicApi.access(controller.signal).then(value => {
      if (!controller.signal.aborted) setAccess(value)
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => controller.abort()
  }, [])

  async function change(scope: MusicScope) {
    if (busy || !access) return
    const permission = access[scope]
    setBusy(scope)
    setIssue(undefined)
    // Immediately unmount the preview on revoke, even if the network later fails.
    if (permission.granted) {
      setAccess({ ...access, [scope]: { ...permission, granted: false } })
      notify()
    }
    try {
      if (permission.granted) setAccess(await musicApi.revoke(scope))
      else if (permission.confirmation_token) setAccess(await musicApi.grant(scope, permission.confirmation_token))
    } catch {
      setIssue(scope)
    } finally {
      notify()
      setBusy(undefined)
    }
  }

  if (failed) return <div role="alert">{t('music.error')} <button className={action} onClick={retry}>{t('music.retry')}</button></div>
  if (!access) return <p role="status">{t('workbench.loading')}</p>
  return (
    <div className={settings ? 'divide-y divide-[var(--color-border)]' : 'studio-grid'}>
      {(['project', 'resources'] as const).map(scope => {
        const { granted, available, alias, confirmation_token } = access[scope]
        const Icon = scope === 'project' ? AudioLines : Cpu
        const title = t('music.' + scope)
        const button = t(granted ? 'music.revoke' : 'music.grant')
        return (
          <section key={scope} className={settings ? 'py-4' : card + ' studio-' + scope}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 break-words font-semibold">
                <Icon className="shrink-0 text-[var(--color-accent)]" size={17} />
                {granted && !settings && alias ? <span className="break-all">{alias} · {title}</span> : title}
              </h2>
              <span className={'studio-state ' + (granted ? 'on' : '')}>{t(!available ? 'music.unavailable' : granted ? 'music.allowed' : 'music.denied')}</span>
            </div>
            {alias && !granted && <p className="mt-3 break-words text-xl font-semibold">{alias}</p>}
            {alias && granted && settings && <p className="mt-2 break-words font-medium">{alias}</p>}
            {(!granted || settings) && <p className={'my-3 ' + muted}>{t('music.' + scope + 'Hint')}
              {scope === 'project' && access.project.includes_isolated_export && ' ' + t('music.isolatedHint')}</p>}
            {issue === scope && <div role="alert" className="py-2 text-[var(--color-danger)]">
              {t('music.error')} <button className="underline" onClick={retry}>{t('music.retry')}</button>
            </div>}
            {available && issue !== scope && (
              <button className={granted ? 'mt-2 text-xs text-[var(--color-text-secondary)] underline underline-offset-4' : action}
                aria-label={button + ' · ' + title} disabled={!!busy || (!granted && !confirmation_token)}
                onClick={() => void change(scope)}>{button}</button>
            )}
            {!settings && granted && (scope === 'project'
              ? <Snapshot title={title} read={musicApi.project} retry={retry}>{data => <ProjectView data={data} />}</Snapshot>
              : <Snapshot title={title} read={musicApi.resources} retry={retry}>{data => <ResourcesView data={data} />}</Snapshot>)}
            {!available && <button className={action} onClick={retry}>{t('music.retry')}</button>}
            {!settings && available && !granted && <p className={'mt-6 border-t border-[var(--color-border)] pt-4 ' + muted}>{t('music.waiting')}</p>}
          </section>
        )
      })}
    </div>
  )
}

function Snapshot<T extends { captured_at?: string }>({ title, read, retry, children }: {
  title: string
  read: (signal: AbortSignal) => Promise<T>
  retry: () => void
  children: (value: T) => ReactNode
}) {
  const { t, i18n } = useTranslation()
  const [data, setData] = useState<T>()
  const [status, setStatus] = useState<'idle' | 'reading' | 'failed'>('idle')
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [])

  async function load() {
    current.current?.abort()
    const controller = new AbortController()
    current.current = controller
    setData(undefined)
    setStatus('reading')
    try {
      const value = await read(controller.signal)
      if (controller.signal.aborted) return
      setData(value)
      setStatus('idle')
    } catch {
      if (!controller.signal.aborted) setStatus('failed')
    }
  }

  const label = t(status === 'reading' ? 'music.reading' : data ? 'music.refresh' : 'music.load')
  return (
    <div className="mt-5 space-y-5 border-t border-[var(--color-border)] pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button className={action} aria-label={label + ' · ' + title} disabled={status === 'reading'} onClick={() => void load()}>
          <RefreshCw size={14} className={status === 'reading' ? 'animate-spin' : ''} />{label}
        </button>
        <span className={muted}>{data?.captured_at
          ? t('music.captured') + ' ' + new Date(data.captured_at).toLocaleString(i18n.language)
          : status === 'idle' && t('music.ready')}</span>
      </div>
      {status === 'failed' && <div role="alert">{t('music.readError')} <button className={action} onClick={retry}>{t('music.retry')}</button></div>}
      {data && children(data)}
    </div>
  )
}
