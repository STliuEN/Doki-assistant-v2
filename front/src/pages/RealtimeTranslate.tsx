import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Clipboard, Download, Eraser, FilePlus2, Loader2, Play, Send } from 'lucide-react'
import { modelConfigApi } from '../api/modelConfig'
import { notesApi } from '../api/notes'
import { translateApi } from '../api/translate'
import { enabled, useWorkbench } from '../features/workbench/context'
import type { ModelConfig } from '../types/api'

type TranslateMode = 'document' | 'dialogue'
type TranslationInfo = { languages: string; model: string }
type DialogueItem = TranslationInfo & {
  id: string
  source: string
  output: string
  status: 'running' | 'done' | 'error'
  error?: string
}

const languageOptions = ['中文', '日语', '英语', '韩语', '法语', '德语', '西班牙语', '俄语', '阿拉伯语']

function modelLabel(config: ModelConfig): string {
  return [config.provider, config.model_name].filter(Boolean).join(' / ') || '未命名模型'
}

function getErrorMessage(error: unknown): string {
  const data = (error as { response?: { data?: { message?: string } } })?.response?.data
  return data?.message || (error instanceof Error ? error.message : '请求没有正常返回')
}

export default function RealtimeTranslate() {
  const { config } = useWorkbench()
  const [documentStatus, setDocumentStatus] = useState<'idle' | DialogueItem['status']>('idle')
  const documentLoading = documentStatus === 'running'
  const [mode, setMode] = useState<TranslateMode>('dialogue')
  const [languageA, setLanguageA] = useState('中文')
  const [languageB, setLanguageB] = useState('日语')
  const [documentInput, setDocumentInput] = useState('')
  const [documentOutput, setDocumentOutput] = useState('')
  const [documentInfo, setDocumentInfo] = useState<TranslationInfo | null>(null)
  const [documentParameters, setDocumentParameters] = useState('')
  const [dialogueInput, setDialogueInput] = useState('')
  const [dialogueItems, setDialogueItems] = useState<DialogueItem[]>([])
  const [selectedModelId, setSelectedModelId] = useState(config.default_model_id ?? 'system-default')
  const [customInstruction, setCustomInstruction] = useState('')
  const [modelConfigs, setModelConfigs] = useState<ModelConfig[]>([])
  const selectedModel = modelConfigs.find(item => item.id === selectedModelId)
  const unavailableModel = selectedModelId !== 'system-default' && !selectedModel
  const translationInfo = { languages: languageA + ' / ' + languageB, model: selectedModel ? modelLabel(selectedModel) : '系统默认' }
  const parameters = JSON.stringify([languageA, languageB, selectedModelId, customInstruction.trim(), config.translation_glossary])
  const outdated = documentStatus === 'done' && documentParameters !== parameters
  const [message, setMessage] = useState('')
  const controllers = useRef(new Map<string, AbortController>())
  const dialogueEndRef = useRef<HTMLDivElement>(null)

  const showMessage = (value: string) => {
    setMessage(value)
    window.setTimeout(() => setMessage(''), 5000)
  }

  useEffect(() => {
    modelConfigApi.list()
      .then((res) => setModelConfigs((res.data || []).filter(model => model.is_active)))
      .catch(() => showMessage('模型配置加载失败'))
    const requests = controllers.current
    return () => requests.forEach(controller => controller.abort())
  }, [])

  useEffect(() => {
    dialogueEndRef.current?.scrollIntoView?.({ behavior: 'smooth' })
  }, [dialogueItems])

  const requestBody = (text: string, fastMode: boolean) => ({
    language_a: languageA,
    language_b: languageB,
    text,
    fast_mode: fastMode,
    ...(customInstruction.trim() ? { custom_instruction: customInstruction.trim() } : {}),
    ...(selectedModelId ? { model_config_id: selectedModelId } : {}),
  })

  const handleDocumentTranslate = async () => {
    if (!documentInput.trim() || documentLoading || unavailableModel) return
    if (languageA === languageB) {
      showMessage('请选择两种不同的语言')
      return
    }

    const controller = new AbortController()
    controllers.current.set('document', controller)
    setDocumentInfo(translationInfo)
    setDocumentParameters(parameters)
    setDocumentStatus('running')
    setDocumentOutput('')
    try {
      await translateApi.streamDialogue(requestBody(documentInput, false), {
        onChunk: content => {
          if (!controller.signal.aborted) setDocumentOutput(value => value + content)
        },
      }, controller.signal)
      if (!controller.signal.aborted) setDocumentStatus('done')
    } catch (error) {
      if (!controller.signal.aborted) {
        setDocumentStatus('error')
        showMessage(getErrorMessage(error))
      }
    } finally {
      if (controllers.current.get('document') === controller) controllers.current.delete('document')
    }
  }

  const translateDialogueLine = async (id: string, text: string) => {
    const controller = new AbortController()
    controllers.current.set(id, controller)
    try {
      await translateApi.streamDialogue(requestBody(text, true), {
        onChunk: content => setDialogueItems(items => items.map(item => (
          item.id === id ? { ...item, output: item.output + content } : item
        ))),
      }, controller.signal)
      setDialogueItems(items => items.map(item => item.id === id ? { ...item, status: 'done' } : item))
    } catch (error) {
      if (!controller.signal.aborted) {
        setDialogueItems(items => items.map(item => (
          item.id === id ? { ...item, status: 'error', error: getErrorMessage(error) } : item
        )))
      }
    } finally {
      controllers.current.delete(id)
    }
  }

  const handleSendDialogue = () => {
    const text = dialogueInput.trim()
    if (!text || unavailableModel) return
    if (languageA === languageB) {
      showMessage('请选择两种不同的语言')
      return
    }

    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`
    setDialogueItems((prev) => [...prev, { ...translationInfo, id, source: text, output: '', status: 'running' }])
    setDialogueInput('')
    void translateDialogueLine(id, text)
  }

  const handleDialogueKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      handleSendDialogue()
    }
  }

  const handleSwapLanguages = () => {
    setLanguageA(languageB)
    setLanguageB(languageA)
  }

  const handleClear = () => {
    if (mode === 'document') {
      setDocumentInput('')
      setDocumentOutput('')
      controllers.current.get('document')?.abort()
      setDocumentStatus('idle')
    } else {
      dialogueItems.forEach(item => controllers.current.get(item.id)?.abort())
      setDialogueInput('')
      setDialogueItems([])
    }
  }

  const currentOutput = mode === 'document'
    ? documentOutput
    : dialogueItems.map((item) => item.output).join('\n')

  const canExport = Boolean(currentOutput.trim()) && (mode === 'document'
    ? documentStatus === 'done'
    : dialogueItems.every(item => item.status === 'done' && item.output.trim()))

  const download = () => {
    const url = URL.createObjectURL(new Blob([currentOutput], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'translation.txt'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const handleCopy = async () => {
    if (!currentOutput.trim()) return
    try {
      await navigator.clipboard.writeText(currentOutput)
      showMessage('翻译结果已复制')
    } catch {
      showMessage('复制失败，请手动选择文本复制')
    }
  }

  const handleSaveNote = async () => {
    if (!canExport || !enabled(config, 'notes')) return
    const items = mode === 'document' && documentInfo
      ? [{ ...documentInfo, source: documentInput, output: documentOutput }]
      : dialogueItems
    const languages = [...new Set(items.map(item => item.languages))]
    const content = items.map(item => [
      '## ' + item.languages + ' · ' + item.model,
      '',
      '原文\n' + item.source,
      '',
      '译文\n' + item.output,
    ].join('\n')).join('\n\n')

    try {
      await notesApi.create({
        title: languages.length === 1 ? `实时翻译 ${languages[0]}` : '多语对话翻译',
        content,
        category: '实时翻译',
        tags: ['实时翻译', ...new Set(languages.flatMap(pair => pair.split(' / ')))],
      })
      showMessage('已保存为笔记')
    } catch (error) {
      showMessage(`保存失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <div className="translation-space h-full flex flex-col bg-[var(--color-bg)]">
      <div className="shrink-0 border-b border-[var(--color-border)] bg-[var(--color-card)] px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setMode('dialogue')}
              className={`px-3 py-2 text-sm rounded-md border ${
                mode === 'dialogue'
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent-bg)] text-[var(--color-accent)]'
                  : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)]'
              }`}
            >
              实时对话
            </button>
            <button
              onClick={() => setMode('document')}
              className={`px-3 py-2 text-sm rounded-md border ${
                mode === 'document'
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent-bg)] text-[var(--color-accent)]'
                  : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)]'
              }`}
            >
              整篇翻译
            </button>
          </div>
          {config.translation_glossary.trim() && <span className="text-xs text-[var(--color-text-secondary)]">已应用工作台术语表</span>}
          {message && <span role="status" className="text-sm text-[var(--color-accent)]">{message}</span>}
        </div>

        <fieldset disabled={documentLoading} className="mt-4 flex min-w-0 flex-wrap items-center gap-2 disabled:opacity-70">
          <select
            aria-label="语言 A" value={languageA}
            onChange={(event) => setLanguageA(event.target.value)}
            className="h-9 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] text-sm text-[var(--color-text)]"
          >
            {languageOptions.map((language) => (
              <option key={language} value={language}>{language}</option>
            ))}
          </select>
          <button
            onClick={handleSwapLanguages}
            title="交换语言"
            className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)]"
          >
            <ArrowLeftRight size={16} />
          </button>
          <select
            aria-label="语言 B" value={languageB}
            onChange={(event) => setLanguageB(event.target.value)}
            className="h-9 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] text-sm text-[var(--color-text)]"
          >
            {languageOptions.map((language) => (
              <option key={language} value={language}>{language}</option>
            ))}
          </select>
          <select
            aria-label="翻译模型" value={selectedModelId}
            onChange={(event) => setSelectedModelId(event.target.value)}
            className="h-9 min-w-0 max-w-full px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] text-sm text-[var(--color-text)]"
          >
            <option value="system-default">系统默认</option>
            {unavailableModel && <option disabled value={selectedModelId}>模型不可用，请重新选择</option>}
            {modelConfigs.map((config) => (
              <option key={config.id} value={config.id}>
                {modelLabel(config)}
                {config.is_default ? '（默认）' : ''}
              </option>
            ))}
          </select>
          <input
            value={customInstruction}
            maxLength={2000}
            onChange={(event) => setCustomInstruction(event.target.value)}
            placeholder="额外要求，如：用鲁迅的语气"
            className="h-9 min-w-0 basis-56 grow px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-placeholder)]"
          />
        </fieldset>
      </div>

      {mode === 'document' ? (
        <div className="translation-document flex-1 min-h-0 grid grid-cols-2">
          <section className="min-h-0 flex flex-col border-r border-[var(--color-border)]">
            <div className="h-11 shrink-0 px-5 flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-bg-secondary)]">
              <span className="text-sm font-medium text-[var(--color-text)]">输入</span>
              <span className="text-xs text-[var(--color-text-tertiary)]">{documentInput.length} 字符</span>
            </div>
            <textarea
              value={documentInput}
              disabled={documentLoading}
              maxLength={100000}
              onChange={(event) => {
                setDocumentInput(event.target.value)
                setDocumentStatus('idle')
                setDocumentOutput('')
              }}
              placeholder={`输入 ${languageA} 或 ${languageB}，整篇翻译会保持上下文一致`}
              className="flex-1 min-h-0 resize-none border-0 bg-[var(--color-card)] p-5 text-sm leading-7 text-[var(--color-text)] placeholder:text-[var(--color-text-placeholder)] focus:outline-none"
            />
          </section>

          <section className="min-h-0 flex flex-col">
            <div className="h-11 shrink-0 px-5 flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-bg-secondary)]">
              <span className="text-sm font-medium text-[var(--color-text)]">译文预览</span>
              {documentStatus === 'error' && <span role="alert">翻译未完成，请重试</span>}
              {outdated && <span role="status" className="text-xs text-[var(--color-warning)]">设置有变，保存时沿用原译文信息</span>}
              {documentLoading && <Loader2 size={16} className="animate-spin text-[var(--color-accent)]" />}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto bg-[var(--color-card)] p-5">
              {documentOutput ? (
                <pre className="whitespace-pre-wrap font-sans text-sm leading-7 text-[var(--color-text)]">{documentOutput}</pre>
              ) : (
                <div className="h-full flex items-center justify-center text-sm text-[var(--color-text-tertiary)]">
                  翻译结果会显示在这里
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col bg-[var(--color-card)]">
          <div className="h-11 shrink-0 grid grid-cols-2 border-b border-[var(--color-border)] bg-[var(--color-bg-secondary)]">
            <div className="px-5 flex items-center border-r border-[var(--color-border)]">
              <span className="text-sm font-medium text-[var(--color-text)]">对话输入</span>
            </div>
            <div className="px-5 flex items-center">
              <span className="text-sm font-medium text-[var(--color-text)]">实时译文</span>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-5">
            {dialogueItems.length === 0 ? (
              <div className="h-full grid grid-cols-2 gap-6">
                <div className="h-full flex items-center justify-center text-sm text-[var(--color-text-tertiary)]">
                  输入内容会显示在这里
                </div>
                <div className="h-full flex items-center justify-center text-sm text-[var(--color-text-tertiary)]">
                  译文会逐句显示在这里
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {dialogueItems.map((item) => (
                  <div key={item.id} className="grid grid-cols-2 gap-6 items-stretch">
                    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-sm leading-6 text-[var(--color-text)] whitespace-pre-wrap break-words">
                      {item.source}
                    </div>
                    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-sm leading-6 text-[var(--color-text)] whitespace-pre-wrap break-words">
                      {item.output || (item.status === 'running' ? '翻译中...' : '')}
                      {item.status === 'running' && <Loader2 size={14} className="ml-2 inline animate-spin text-[var(--color-accent)]" />}
                      {item.status === 'error' && (
                        <div className="mt-2 flex items-center gap-3">
                          <span className="text-[var(--color-danger)]">{item.error || '翻译失败'}</span>
                          <button className="text-[var(--color-accent)]" onClick={() => {
                            setDialogueItems(items => items.filter(row => row.id !== item.id))
                            setDialogueInput(value => value ? value + '\n' + item.source : item.source)
                          }}>移回输入框</button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                <div ref={dialogueEndRef} />
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-[var(--color-border)] p-4">
            <div className="flex gap-2">
              <textarea
                value={dialogueInput}
                maxLength={100000}
                onChange={(event) => setDialogueInput(event.target.value)}
                onKeyDown={handleDialogueKeyDown}
                placeholder="输入一句话，按 Enter 发送，Shift+Enter 换行"
                rows={2}
                className="flex-1 resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm leading-6 text-[var(--color-text)] placeholder:text-[var(--color-text-placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              />
              <button
                onClick={handleSendDialogue}
                disabled={!dialogueInput.trim() || unavailableModel}
                className="w-10 rounded-md bg-[var(--color-accent)] text-white inline-flex items-center justify-center disabled:opacity-50"
                title="发送"
              >
                <Send size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="shrink-0 border-t border-[var(--color-border)] bg-[var(--color-card)] px-6 py-3">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            onClick={handleClear}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-md border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)]"
          >
            <Eraser size={16} />
            清空
          </button>
          <button
            onClick={handleCopy}
            disabled={!canExport}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-md border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] disabled:opacity-50"
          >
            <Clipboard size={16} />
            复制
          </button>
          <button onClick={download} disabled={!canExport}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-md border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] disabled:opacity-50">
            <Download size={16} />
            下载译文
          </button>
          {enabled(config, 'notes') && <button
            onClick={handleSaveNote}
            disabled={!canExport}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-md border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] disabled:opacity-50"
          >
            <FilePlus2 size={16} />
            保存笔记
          </button>}
          {mode === 'document' && (
            <button
              onClick={handleDocumentTranslate}
              disabled={!documentInput.trim() || documentLoading || unavailableModel}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm rounded-md bg-[var(--color-accent)] text-white disabled:opacity-50"
            >
              {documentLoading ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
              开始翻译
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
