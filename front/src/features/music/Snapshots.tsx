import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MusicProject, MusicResources } from '../../api/music'

const secondary = 'text-xs text-[var(--color-text-secondary)]'
const block = 'rounded-lg bg-[var(--color-bg-secondary)] p-4'
const row = 'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'
const divider = 'divide-y divide-[var(--color-border)]'
const filters = ['all', 'needs_review', 'candidate', 'confirmed'] as const

function Metrics({ values }: { values: [string, string | number][] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {values.map(([name, value]) => (
        <div key={name} className={block + ' min-w-0 break-words'}>
          <dt className={secondary}>{name}</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function ProjectView({ data }: { data: MusicProject }) {
  const { t } = useTranslation()
  const { latest_iteration: take, audio_spec: audio, grid_summary: grid, part_adoptions: parts } = data
  const [filter, setFilter] = useState<typeof filters[number]>('all')
  const events = grid && [
    ...(grid.sections ?? []).map(s => ({ ...s, label: s.name })),
    ...grid.tempo_events.map(e => ({ ...e, label: e.bpm + ' BPM' })),
    ...grid.time_signatures.map(s => ({ bar: s.bar, beat: 1, label: s.numerator + '/' + s.denominator })),
  ].sort((a, b) => a.bar - b.bar || a.beat - b.beat)

  return (
    <>
      <div className={row}>
        <h3 className="text-base font-semibold">{t('music.revision')} · rev {data.revision}</h3>
        <span className={secondary}>{[
          data.workflow && t('music.' + data.workflow),
          audio && audio.sample_rate / 1000 + ' kHz · ' + audio.bit_depth + ' bit · ' + audio.ppq + ' PPQ',
        ].filter(Boolean).join(' · ')}</span>
      </div>
      <Metrics values={[
        [t('music.tracks'), data.track_count], [t('music.assets'), data.asset_count],
        [t('music.bars'), grid?.total_bars ?? '—'],
      ]} />
      {take ? (
        <div className="space-y-3 border-t border-[var(--color-border)] pt-5">
          <div className={row}>
            <h3 className="text-base font-semibold">{t('music.iteration')} · rev {take.revision}</h3>
            <span className="font-medium text-[var(--color-accent)]">{t('music.bars')} {take.start_bar}–{take.end_bar}</span>
          </div>
          <Metrics values={[
            [t('music.notes'), take.notes], [t('music.renderedTracks'), take.tracks], [t('music.trimmed'), take.trimmed_notes],
            ['LUFS-I', take.lufs_integrated?.toFixed(2) ?? '—'], ['True peak', take.true_peak_db.toFixed(2) + ' dB'], [t('music.clipped'), take.clipped_samples],
          ]} />
          <div className={row}><span className={secondary}>{t('music.vocal')}</span>
            <span>{t('music.' + take.vocal_render)} · {t(take.vocal_mixed ? 'music.mixed' : 'music.unmixed')}</span>
          </div>
          <div className={row}><span className={secondary}>Cubase</span>
            <span>{t(take.cubase_validated ? 'music.validated' : 'music.unvalidated')} · {t('music.unapplied')}</span>
          </div>
        </div>
      ) : <p className={secondary}>{t('music.noIteration')}</p>}
      <div className="space-y-3 border-t border-[var(--color-border)] pt-5">
        <h3 className="font-semibold">{t('music.parts')}</h3>
        {!parts.length ? <p className={secondary}>{t('music.noParts')}</p> : <>
          <div className="flex flex-wrap gap-2">
            {filters.map(id => (
              <button key={id} aria-pressed={id === filter} onClick={() => setFilter(id)}
                className={'rounded-md px-3 py-1.5 text-xs ' + (id === filter ? 'bg-[var(--color-accent-bg)] text-[var(--color-accent)]' : 'bg-[var(--color-bg-secondary)]')}>
                {t('music.' + id)} {parts.filter(p => id === 'all' || p.status === id).length}
              </button>
            ))}
          </div>
          <ul className={divider}>
            {parts.filter(p => filter === 'all' || p.status === filter).map((p, i) => (
              <li key={i} className={row + ' break-all py-3'}>
                <span>{p.part_name} · {p.version}</span>
                <span>{t('music.' + p.status)} · {t('music.pending')} {p.pending_count}</span>
              </li>
            ))}
          </ul>
        </>}
      </div>
      {grid && <div>
        <div className={row}>
          <h3 className="font-semibold">{t('music.timeline')}</h3>
          <span className={secondary}>{t('music.pickup')} {grid.pickup_beats ?? 0} {t('music.beat')}</span>
        </div>
        <ol className={divider + ' mt-2 max-h-64 overflow-y-auto'}>
          {events?.map((event, i) => (
            <li key={i} className={row + ' py-2'}>
              <span className="font-mono text-xs text-[var(--color-accent)]">{t('music.bars')} {event.bar} · {t('music.beat')} {event.beat}</span>
              <span className="break-all">{event.label}</span>
            </li>
          ))}
        </ol>
      </div>}
    </>
  )
}

function Meter({ title, value, detail }: { title: string; value: number; detail: string }) {
  return (
    <div>
      <div className={row}><span className="font-medium">{title}</span><span className="tabular-nums">{detail}</span></div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--color-bg-tertiary)]">
        <div className="h-full rounded-full bg-[var(--color-accent)]" style={{ width: Math.min(value, 100) + '%' }} />
      </div>
    </div>
  )
}

export function ResourcesView({ data }: { data: MusicResources }) {
  const { t } = useTranslation()
  const { effective: limits, available_mib: free, total_mib: total, gpu, cubase } = data
  return (
    <>
      <div className="space-y-5">
        <Meter title="CPU" value={data.cpu_percent} detail={data.cpu_percent + '%'} />
        {data.logical_processors && <p className={secondary}>{data.logical_processors} {t('music.threads')}</p>}
        <Meter title={t('music.memory')} value={100 * free / total} detail={free + ' / ' + total + ' MiB'} />
        {gpu?.length ? gpu.map((device, i) => (
          <div key={i}>
            <Meter title={'GPU ' + i} value={device.load_percent} detail={device.load_percent + '%'} />
            <p className={'mt-2 ' + secondary}>{device.used_mib} / {device.total_mib} MiB VRAM</p>
          </div>
        )) : <p className={secondary}>{t('music.gpuUnknown')}</p>}
      </div>
      <div className={block + ' space-y-2'}>
        <h3 className="font-semibold">{t('music.limits')}</h3>
        <p>{limits.jobs} {t('music.jobs')} · {limits.threads_per_job} {t('music.perJob')}</p>
        {limits.realtime && <p className={secondary}>{t('music.realtime')}</p>}
      </div>
      {cubase.length ? cubase.map((instance, i) => (
        <div className={row} key={i}>
          <span>Cubase {i + 1}</span>
          <span>{t(instance.protected === null ? 'music.unknown' : instance.protected ? 'music.protected' : 'music.unprotected')}</span>
        </div>
      )) : <p className={secondary}>{t('music.closed')}</p>}
    </>
  )
}
