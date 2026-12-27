import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { executeArrangement, type ArrangementPreview } from '../../api/arrangement'

type Props = { preview: ArrangementPreview, onClose: () => void }

export default function Arrangement(props: Props) {
  return <Plan key={props.preview.preview_id} {...props} />
}

function Plan({ preview, onClose }: Props) {
  const { i18n } = useTranslation()
  const en = i18n.language.startsWith('en')
  const [confirmed, setConfirmed] = useState(false)
  const [phase, setPhase] = useState<'ready' | 'busy' | 'expired' | 'failed' | 'done'>('ready')
  const [run, setRun] = useState('')
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle')
  const request = useRef<AbortController | null>(null)
  const expiry = Date.parse(preview.expires_at)
  const { draft } = preview
  const amount = draft.amount > 0 ? '+' + draft.amount : String(draft.amount)
  const edit = {
    velocity: (en ? 'Velocity ' : '力度 ') + amount,
    transpose: en ? 'Transpose ' + amount + ' semitones' : '移调 ' + amount + ' 半音',
    echo: (en ? 'Echo ' : '回声延迟 ') + draft.amount + ' ticks',
    pulse: (en ? 'Pulse every ' : '重新触发间隔 ') + draft.amount + ' ticks',
  }[draft.operation]
  useEffect(() => {
    const timer = window.setTimeout(() => setPhase(value => value === 'ready' ? 'expired' : value), Math.max(0, expiry - Date.now()))
    return () => {
      window.clearTimeout(timer)
      request.current?.abort()
    }
  }, [expiry])

  async function execute() {
    if (phase !== 'ready' || !confirmed || request.current) return
    if (!(expiry > Date.now())) return setPhase('expired')
    const controller = new AbortController()
    request.current = controller
    setPhase('busy')
    try {
      const result = await executeArrangement(preview.preview_id, controller.signal)
      if (controller.signal.aborted) return
      if (result.project_revision !== preview.project_revision || result.iteration_revision !== preview.iteration_revision
        || result.tracks !== preview.tracks || result.total_notes !== preview.total_notes
        || result.changed_notes !== preview.changed_notes || result.added_notes !== preview.added_notes
        || result.draft.track !== draft.track || result.draft.start_bar !== draft.start_bar || result.draft.end_bar !== draft.end_bar
        || result.draft.operation !== draft.operation || result.draft.amount !== draft.amount) throw new Error('Unexpected receipt')
      setRun(result.run_id)
      setPhase('done')
    } catch {
      if (!controller.signal.aborted) setPhase('failed')
    }
  }

  return (
    <section className="arrangement-result space-y-3 tabular-nums">
      <h4 className="font-semibold">{en ? 'Isolated arrangement' : '隔离编曲预览'} · {edit}</h4>
      <p>{en ? 'Project' : '工程'} r{preview.project_revision} · {en ? 'Take' : '制作'} r{preview.iteration_revision}
        {' · '}{en ? 'Track' : '补丁轨'} {draft.track}/{preview.tracks} · {en ? 'Bars' : '小节'} {draft.start_bar}–{draft.end_bar}</p>
      <p>{en ? 'Notes changed' : '修改音符'} {preview.changed_notes} · {en ? 'Added' : '新增'} {preview.added_notes}
        {' · '}{en ? 'Total' : '合计'} {preview.total_notes}</p>
      <p>{en ? 'Creates new MIDI and A/B audio files locally and checks them for import. Cubase and the source project stay untouched.'
        : '仅在本机隔离目录新建 MIDI 和 A/B 导听文件，并进行音频体检和导入前校验。不会操作 Cubase 或改写原工程。'}</p>
      {phase === 'ready' && <>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          {en ? 'I approve this isolated change once' : '我已核对范围，仅同意本次隔离写入'}
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="rounded-md bg-[var(--color-accent)] px-3 py-1.5 font-medium text-white disabled:opacity-40"
            disabled={!confirmed} onClick={() => void execute()}>{en ? 'Create isolated files' : '确认生成隔离文件'}</button>
          <button type="button" onClick={onClose}>{en ? 'Dismiss' : '放弃预览'}</button>
          <span>{en ? 'Expires at ' : '有效至 '}{new Date(expiry).toLocaleTimeString()}</span>
        </div>
      </>}
      {phase === 'expired' && <p role="alert">{en ? 'Expired. Request a new preview.' : '预览已过期，请重新生成。'}</p>}
      {phase === 'busy' && <p role="status">{en ? 'Creating and checking files. Closing the view will not cancel the job.'
        : '正在生成并校验文件。关闭页面不会取消已发出的任务。'}</p>}
      {phase === 'failed' && <p role="alert">{en ? 'No verified receipt. Check local outputs before requesting a new preview.'
        : '未取得有效回执。请先核对本机产物，再重新预览。'}</p>}
      {phase === 'done' && <div className="space-y-2">
        <p role="status">{en ? 'Isolated files verified. Cubase unchanged.' : '隔离文件已通过校验，生产工程未应用。'} · {run}</p>
        <p>{en ? 'Search the local Hub .agent-runs/arrangements folder for this run ID. Open review.html next to the two WAV files to compare A/B. The MIDI file is delivery.mid.'
          : '在本机 Hub 的 .agent-runs/arrangements 目录下搜索运行编号。将两份 WAV 留在同一目录，打开 review.html 对比 A/B。交付文件为 delivery.mid。'}</p>
        <button type="button" className="underline underline-offset-4" onClick={async () => {
          try {
            await navigator.clipboard.writeText(run)
            setCopy('done')
          } catch {
            setCopy('failed')
          }
        }}>{copy === 'done' ? (en ? 'Copied' : '已复制') : (en ? 'Copy run ID' : '复制运行编号')}</button>
        {copy === 'failed' && <p role="alert">{en ? 'Select the run ID above to copy it.' : '请手动选取上方运行编号复制。'}</p>}
      </div>}
      {phase !== 'ready' && phase !== 'busy' &&
        <button type="button" onClick={onClose}>{en ? 'Close' : '关闭'}</button>}
    </section>
  )
}
