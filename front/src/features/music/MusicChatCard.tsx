import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AudioLines, X } from 'lucide-react'
import { musicApi, musicChannel, type MusicProject } from '../../api/music'
import { IsolatedVerification } from './Snapshots'
import MusicChatConsent from './MusicChatConsent'

// Keep labels, paths, part names and other free text out of the chat component's state.
function summarize(project: MusicProject) {
  const take = project.latest_iteration
  if (take && (take.cubase_applied !== false || take.revision > project.revision)) throw new Error('Invalid production state')
  return {
    revision: project.revision,
    arrangement: project.arrangement_available === true,
    tracks: project.track_count,
    pending: project.part_adoptions.reduce((total, part) => total + part.pending_count, 0),
    confirmed: project.part_adoptions.filter(part => part.status === 'confirmed').length,
    parts: project.part_adoptions.length,
    latest_iteration: take && {
      revision: take.revision, tracks: take.tracks, notes: take.notes,
      start: take.start_bar, end: take.end_bar, validated: take.cubase_validated,
      verifiable: project.isolated_export_available && take.cubase_validated,
    },
  }
}

type Preview = 'reading' | 'failed' | 'stale' | ReturnType<typeof summarize>

// Reading a project never invokes a model. Sharing requires a separate, explicit confirmation.
export default function MusicChatCard({ modelId, sessionId }: { modelId?: string, sessionId?: string }) {
  const { t, i18n } = useTranslation()
  const [preview, setPreview] = useState<Preview>()
  const current = useRef<AbortController | null>(null)

  const clear = useCallback(() => {
    current.current?.abort()
    setPreview(undefined)
  }, [])

  useEffect(() => {
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(musicChannel)
    if (channel) channel.onmessage = clear
    document.addEventListener('visibilitychange', clear)
    window.addEventListener('pagehide', clear)
    window.addEventListener('pageshow', clear)
    return () => {
      current.current?.abort()
      channel?.close()
      document.removeEventListener('visibilitychange', clear)
      window.removeEventListener('pagehide', clear)
      window.removeEventListener('pageshow', clear)
    }
  }, [clear])

  async function read() {
    current.current?.abort()
    const controller = new AbortController()
    current.current = controller
    setPreview('reading')
    try {
      const project = await musicApi.project(controller.signal)
      if (!controller.signal.aborted) setPreview(summarize(project))
    } catch {
      if (!controller.signal.aborted) setPreview('failed')
    }
  }

  const data = typeof preview === 'object' ? preview : null
  const take = data?.latest_iteration
  const label = preview === 'reading' ? 'music.reading' : data ? 'music.chatRefresh' : 'music.chatRead'
  return (
    <section aria-label={t('music.chatRead')} className="space-y-2 text-xs text-[var(--color-text-secondary)]">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void read()} disabled={preview === 'reading'}
          className="inline-flex items-center gap-1 rounded-md bg-[var(--color-accent-bg)] px-2 py-1.5 font-medium text-[var(--color-accent)] disabled:opacity-50">
          <AudioLines size={14} />{t(label)}
        </button>
        <span>{t('music.chatLocal')}</span>
        {preview && <button type="button" onClick={clear} aria-label={t('music.chatClear')}
          className="ml-auto rounded p-1 hover:bg-[var(--color-bg-hover)]"><X size={16} /></button>}
      </div>
      {(preview === 'failed' || preview === 'stale') &&
        <p role="alert">{t(preview === 'stale' ? 'music.verifyError' : 'music.chatError')}</p>}
      {data && <div className="space-y-2 rounded-lg border border-[var(--color-border)] p-3 leading-5 tabular-nums text-[var(--color-text)]">
        <div role="status">
          <p className="font-semibold">{t('music.revision')} · rev {data.revision}</p>
          <p>{t('music.tracks')} {data.tracks} · {t('music.confirmedParts')} {data.confirmed} / {data.parts} · {t('music.pending')} {data.pending}</p>
          {take ? <>
            <p>{t('music.iteration')} · rev {take.revision} · {t('music.bars')} {take.start}–{take.end} · {t('music.renderedTracks')} {take.tracks} · {t('music.notes')} {take.notes}</p>
            <p>Cubase · {t(take.validated ? 'music.validated' : 'music.unvalidated')} · {t('music.unapplied')}</p>
          </> : <p>{t('music.noIteration')}</p>}
        </div>
        {take?.verifiable && <IsolatedVerification project={data} onInvalidated={() => setPreview('stale')} />}
        {modelId && <MusicChatConsent key={JSON.stringify([modelId, sessionId, data.revision, i18n.language])}
          modelId={modelId} sessionId={sessionId} revision={data.revision} take={take ?? undefined} arrangement={data.arrangement && !!take?.verifiable} />}
      </div>}
    </section>
  )
}
