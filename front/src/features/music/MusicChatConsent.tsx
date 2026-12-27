import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { AudioLines, ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { musicApi, type MusicChatSelection, type MusicChatAnswer, type MusicChatPreview } from '../../api/music'
import Arrangement from './Arrangement'

type Take = { start: number, end: number, tracks: number }
type Preset = NonNullable<MusicChatSelection['preset']>
type Props = { modelId: string, sessionId?: string, revision: number, arrangement: boolean, take?: Take }
type State =
  | { phase: 'idle' | 'loading' | 'sending' | 'failed' | 'expired' }
  | { phase: 'preview', selection: MusicChatSelection, preview: MusicChatPreview }
  | { phase: 'answer', answer: MusicChatAnswer }

const secondary = 'rounded-md border border-[var(--color-border)] px-2 py-1 font-medium hover:bg-[var(--color-bg-hover)]'

function Decision({ title, step, onCancel, children }: {
  title: string, step: string, onCancel?: () => void, children: React.ReactNode
}) {
  return <Dialog.Root open onOpenChange={open => { if (!open) onCancel?.() }}>
    <Dialog.Portal>
      <Dialog.Overlay className="decision-shade" />
      <Dialog.Content className="decision-sheet" aria-describedby={undefined}
        onOpenAutoFocus={event => { event.preventDefault(); (event.currentTarget as HTMLElement).focus() }}>
        <p className="page-kicker"><AudioLines size={17} />{step}</p>
        <Dialog.Title className="text-xl font-semibold mb-4">{title}</Dialog.Title>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}

export default function MusicChatConsent({ modelId, sessionId, revision, arrangement, take }: Props) {
  const { i18n } = useTranslation()
  const en = i18n.language.startsWith('en')
  const [state, setState] = useState<State>({ phase: 'idle' })
  const [preset, setPreset] = useState<Preset>()
  const idle = () => setState({ phase: 'idle' })
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (state.phase !== 'preview') return
    const timer = window.setTimeout(() => setState({ phase: 'expired' }), state.preview.expires_in * 1000)
    return () => window.clearTimeout(timer)
  }, [state])

  async function prepare(purpose: MusicChatSelection['purpose']) {
    if (request.current) return
    const selection: MusicChatSelection = {
      ...(purpose === 'arrangement' && preset ? { preset } : {}),
      model_config_id: modelId, session_id: sessionId ?? null, revision, purpose, language: en ? 'en' : 'zh',
    }
    const controller = new AbortController()
    request.current = controller
    setState({ phase: 'loading' })
    try {
      const preview = await musicApi.chatPreview(selection, controller.signal)
      if (!controller.signal.aborted) setState({ phase: 'preview', selection, preview })
    } catch {
      if (!controller.signal.aborted) setState({ phase: 'failed' })
    } finally {
      request.current = null
    }
  }

  async function send() {
    if (state.phase !== 'preview' || request.current) return
    const controller = new AbortController()
    request.current = controller
    setState({ phase: 'sending' })
    try {
      const answer = await musicApi.chatConfirm(state.selection, state.preview.token, controller.signal)
      if (controller.signal.aborted) return
      if (state.selection.purpose === 'analysis' ? !answer.text || answer.arrangement : !answer.arrangement || answer.text) {
        throw new Error('Unexpected music response')
      }
      setState({ phase: 'answer', answer })
    } catch {
      if (!controller.signal.aborted) setState({ phase: 'failed' })
    } finally {
      request.current = null
    }
  }

  if (state.phase === 'loading') return <p role="status">{en ? 'Preparing preview locally…' : '正在本机准备预览…'}</p>
  if (state.phase === 'sending') return <p role="status">{en ? 'Request sent. Waiting for the model…' : '已确认，正在等待模型回复…'}</p>
  if (state.phase === 'preview') {
    const draft = state.selection.purpose === 'arrangement'
    const { model_name, origin, provider, prompt, expires_in } = state.preview
    return (
      <Decision onCancel={idle} step={draft ? (en ? '01 / 02   ·   Model' : '01 / 02   ·   发送给模型') : (en ? 'Model' : '发送给模型')}
        title={draft ? (en ? 'Arrangement request' : '编曲草案请求') : (en ? 'Progress analysis' : '进度分析请求')}>
        <section className="space-y-3">
        <p className="break-all"><bdi>{model_name}</bdi> · {provider} · <bdi>{origin}</bdi></p>
        <p>{en ? 'Only this text will be sent. The provider may retain it.' : '仅发送下方原文，模型服务方可能留存内容。'}</p>
        <pre className="whitespace-pre-wrap break-words rounded-xl bg-[var(--color-bg-secondary)] p-4 font-sans">{prompt}</pre>
        {draft && <p>{en ? 'The draft will be checked locally. Creating files requires separate approval.'
          : '仅在本机预演草案。生成隔离文件还需单独确认。'}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void send()}
            className="primary-action">
            {draft ? (en ? 'Send once for a draft' : '确认发送一次并请求草案') : (en ? 'Send once for analysis' : '确认发送一次并分析')}
            <ArrowRight size={15} />
          </button>
          <button type="button" className={secondary} onClick={idle}>{en ? 'Cancel' : '取消发送'}</button>
          <span>{en ? 'Valid for ' + expires_in + ' s' : '有效期 ' + expires_in + ' 秒'}</span>
        </div>
        </section>
      </Decision>
    )
  }
  if (state.phase === 'answer') {
    if (state.answer.arrangement) return (
      <Decision step={en ? '02 / 02   ·   Local only' : '02 / 02   ·   仅限本机'} title={en ? 'Review the isolated change' : '核对隔离编曲范围'}>
        <Arrangement preview={state.answer.arrangement} onClose={idle} />
      </Decision>
    )
    return <section className="space-y-2 border-t border-[var(--color-border)] pt-2">
      <h4 className="font-semibold">{en ? 'Temporary reply · not saved to chat' : '临时回复 · 不写入聊天记录'}</h4>
      <p className="whitespace-pre-wrap break-words">{state.answer.text}</p>
      <button type="button" className={secondary} onClick={() => setState({ phase: 'idle' })}>{en ? 'Dismiss reply' : '清除回复'}</button>
    </section>
  }
  const invalid = !!(preset && take && (!Number.isInteger(preset.start_bar) || !Number.isInteger(preset.end_bar)
    || preset.start_bar < take.start || preset.end_bar > take.end
    || preset.start_bar > preset.end_bar || preset.end_bar - preset.start_bar >= 16))
  return (
    <div className="space-y-2">
      {state.phase === 'failed' && <p role="alert">{en ? 'Request failed. Check the model and access, then preview again.'
        : '未获得有效结果，请检查模型和授权后重新预览。'}</p>}
      {state.phase === 'expired' && <p role="alert">{en ? 'Preview expired. Preview again to share.' : '本次预览已过期，请重新预览。'}</p>}
      {arrangement && take && (
        <div className="space-y-2">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={!!preset} onChange={event => setPreset(event.target.checked ? {
              operation: 'echo', track: 1, start_bar: take.start, end_bar: Math.min(take.start + 3, take.end),
            } : undefined)} />
            {en ? 'Set the operation, track and bars' : '指定编曲操作、轨道与小节'}
          </label>
          {preset && <fieldset className="preset-grid">
            <label>{en ? 'Operation' : '操作'}
              <select value={preset.operation} onChange={e => setPreset({ ...preset, operation: e.target.value as Preset['operation'] })}>
                <option value="echo">{en ? 'Echo' : '回声'}</option>
                <option value="velocity">{en ? 'Velocity' : '力度'}</option>
                <option value="transpose">{en ? 'Transpose' : '移调'}</option>
                <option value="pulse">{en ? 'Pulse' : '脉冲'}</option>
              </select>
            </label>
            <label>{en ? 'Track' : '补丁轨'}
              <select value={preset.track} onChange={e => setPreset({ ...preset, track: Number(e.target.value) })}>
                {Array.from({ length: Math.min(128, take.tracks) }, (_, i) => <option key={i}>{i + 1}</option>)}
              </select>
            </label>
            <label>{en ? 'First bar' : '起始小节'}
              <input type="number" min={take.start} max={take.end} value={preset.start_bar || ''} onChange={e => {
                const start = Number(e.target.value)
                const end = Math.min(take.end, start + 15, Math.max(start, preset.end_bar))
                setPreset({ ...preset, start_bar: start, end_bar: end })
              }} />
            </label>
            <label>{en ? 'Last bar' : '结束小节'}
              <input type="number" min={preset.start_bar} max={Math.min(take.end, preset.start_bar + 15)}
                value={preset.end_bar || ''} onChange={e => setPreset({ ...preset, end_bar: Number(e.target.value) })} />
            </label>
          </fieldset>}
          {invalid && <p role="alert">{en ? 'Select up to 16 bars within the take.' : '请在最近制作范围内选择连续的 1 至 16 小节。'}</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondary} onClick={() => void prepare('analysis')}>{en ? 'Preview analysis request' : '预览进度分析请求'}</button>
        {arrangement && <button type="button" disabled={invalid} className={secondary} onClick={() => void prepare('arrangement')}>
          {en ? 'Preview arrangement request' : '预览编曲草案请求'}
        </button>}
      </div>
    </div>
  )
}
