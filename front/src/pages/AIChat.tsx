import { useState, useRef, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowUp, Plus, ListChecks, PenLine, Lightbulb, History, SlidersHorizontal, User, ChevronDown, ChevronRight, Loader2, Wrench, Trash2, RefreshCw, ShieldAlert, Check, X } from 'lucide-react'
import { chatApi, type ChatPromptMode, type ChatSkill, type ChatTool } from '../api/chat'
import { modelConfigApi } from '../api/modelConfig'
import { sessionsApi } from '../api/sessions'
import { useThemeStore } from '../stores/useThemeStore'
import type { ModelConfig } from '../types/api'
import { endpoints } from '../api/endpoints'
import { enabled, useWorkbench } from '../features/workbench/context'
import { useChatStream } from '../features/chat/hooks/useChatStream'
import {
  CHAT_PROMPT_STORAGE_KEY,
  CHAT_SKILLS_STORAGE_KEY,
  CHAT_CONTEXT_STORAGE_KEY,
  CHAT_RAG_RETRIEVAL_STORAGE_KEY,
  CHAT_DEFAULT_SKILLS_SEEN_STORAGE_KEY,
  readSavedContextSettings,
  readSavedRagRetrievalSettings,
  readSavedSkillIds,
  readSeenDefaultSkillIds,
} from '../features/chat/storage'
import {
  quickQuestions,
  type ContextMode,
  type ContextSettings,
  type Message,
  type PendingConfirmation,
  type RagRetrievalMode,
  type RagRetrievalSettings,
} from '../features/chat/types'
import DokiMark from '../components/common/DokiMark'
import ChatWelcome from '../features/chat/components/ChatWelcome'
import MusicChatCard from '../features/music/MusicChatCard'
import { ChatMarkdown } from '../features/chat/components/ChatMarkdown'

export default function AIChat() {
  const { sessionId } = useParams()
  const { owner, config } = useWorkbench()
  const skillsEnabled = enabled(config, 'skills')
  const retrievalEnabled = enabled(config, 'knowledge') && config.retrieval_tool && enabled(config, 'tools') && skillsEnabled
  const lastSessionKey = owner + ':lastSessionId'
  const navigate = useNavigate()
  const { t } = useTranslation()
  const theme = useThemeStore((s) => s.theme)
  const [input, setInput] = useState('')
  const [musicReset, setMusicReset] = useState(0)
  const [messages, setMessages] = useState<Message[]>([])
  const { runStream, loading, formatThinkingDetail, cancel } = useChatStream(setMessages)
  const [currentThinking, setCurrentThinking] = useState('')
  const [currentSteps, setCurrentSteps] = useState<string[]>([])
  const [currentStepDetails, setCurrentStepDetails] = useState<string[]>([])
  const [showThinking, setShowThinking] = useState(false)
  const composer = useRef<HTMLTextAreaElement>(null)
  const session = useRef(sessionId)
  const historyGeneration = useRef(0)
  const [historyError, setHistoryError] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(Boolean(sessionId))
  const [modelConfigs, setModelConfigs] = useState<ModelConfig[]>([])
  const [promptModes, setPromptModes] = useState<ChatPromptMode[]>([
    { value: 'main_prompt', label: '默认助手' },
  ])
  const [skills, setSkills] = useState<ChatSkill[]>([])
  const [tools, setTools] = useState<ChatTool[]>([])
  const [toolsById, setToolsById] = useState<Record<string, ChatTool>>({})
  const [showToolPanel, setShowToolPanel] = useState(false)
  const [showContextPanel, setShowContextPanel] = useState(false)
  const [skillCatalogLoaded, setSkillCatalogLoaded] = useState(false)
  const [skillCatalogError, setSkillCatalogError] = useState('')
  const [selectedModelId, setSelectedModelId] = useState(config.default_model_id ?? 'system-default')
  const unavailableModel = selectedModelId !== 'system-default' && !modelConfigs.some(model => model.id === selectedModelId)
  const [selectedPromptType, setSelectedPromptType] = useState(() => localStorage.getItem(owner + CHAT_PROMPT_STORAGE_KEY) || 'main_prompt')
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>(() => skillsEnabled ? readSavedSkillIds(owner) : [])
  const [contextSettings, setContextSettings] = useState<ContextSettings>(() => readSavedContextSettings(owner))
  const [ragRetrievalSettings, setRagRetrievalSettings] = useState<RagRetrievalSettings>(() => readSavedRagRetrievalSettings(owner))
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    modelConfigApi.list().then((res) => {
      const list = res.data || []
      setModelConfigs(list.filter(model => model.is_active))
    }).catch(() => {})
    chatApi.promptModes().then((res) => {
      const list = res.data || []
      if (list.length > 0) setPromptModes(list)
    }).catch(() => {})
    if (!skillsEnabled) return
    chatApi.skills().then((res) => {
      const catalog = res.data
      if (!catalog) return
      const nextSkills = catalog.skills || []
      const defaultSkillIds = catalog.default_skill_ids || []
      const validSkillIds = new Set(nextSkills.map((skill) => skill.id))
      const hadSavedSkillSelection = localStorage.getItem(owner + CHAT_SKILLS_STORAGE_KEY) !== null
      const seenDefaultSkillIds = readSeenDefaultSkillIds(owner)
      const newDefaultSkillIds = defaultSkillIds.filter((id) => !seenDefaultSkillIds.includes(id))
      setSkills(nextSkills)
      setTools(catalog.tools || [])
      setToolsById(Object.fromEntries((catalog.tools || []).map((tool) => [tool.id, tool])))
      setSelectedSkillIds((current) => {
        const validCurrent = current.filter((id) => validSkillIds.has(id))
        if (hadSavedSkillSelection) {
          return Array.from(new Set([...validCurrent, ...newDefaultSkillIds]))
        }
        return validCurrent.length > 0 ? validCurrent : defaultSkillIds
      })
      localStorage.setItem(owner + CHAT_DEFAULT_SKILLS_SEEN_STORAGE_KEY, JSON.stringify(defaultSkillIds))
      setSkillCatalogError('')
      setSkillCatalogLoaded(true)
    }).catch((error) => {
      console.error('Failed to load skill catalog', error)
      setSkillCatalogError('Skill 列表暂时不可用')
      setSkillCatalogLoaded(true)
    })
  }, [owner, skillsEnabled])

  useEffect(() => {
    localStorage.setItem(owner + CHAT_PROMPT_STORAGE_KEY, selectedPromptType)
  }, [owner, selectedPromptType])

  useEffect(() => {
    if (!skillsEnabled || !skillCatalogLoaded || skillCatalogError) return
    localStorage.setItem(owner + CHAT_SKILLS_STORAGE_KEY, JSON.stringify(selectedSkillIds))
  }, [owner, selectedSkillIds, skillCatalogError, skillCatalogLoaded, skillsEnabled])

  useEffect(() => {
    localStorage.setItem(owner + CHAT_CONTEXT_STORAGE_KEY, JSON.stringify(contextSettings))
  }, [owner, contextSettings])

  useEffect(() => {
    localStorage.setItem(owner + CHAT_RAG_RETRIEVAL_STORAGE_KEY, JSON.stringify(ragRetrievalSettings))
  }, [owner, ragRetrievalSettings])

  const toggleSkill = useCallback((skillId: string) => {
    setSelectedSkillIds((current) => (
      current.includes(skillId)
        ? current.filter((id) => id !== skillId)
        : [...current, skillId]
    ))
  }, [])

  const loadSessionMessages = useCallback(async (id: string) => {
    const request = ++historyGeneration.current
    setLoadingHistory(true)
    setHistoryError(false)
    try {
      const res = await sessionsApi.messages(id)
      if (request !== historyGeneration.current || session.current !== id) return
      if (!res.data?.messages) throw new Error('No messages')
      setMessages(res.data.messages.map(({ id, role, content }) => ({ id, role, content })))
    } catch {
      if (request === historyGeneration.current) setHistoryError(true)
    } finally {
      if (request === historyGeneration.current) setLoadingHistory(false)
    }
  }, [])

  useEffect(() => {
    if (sessionId !== session.current) {
      session.current = sessionId
      cancel?.()
      setMessages([])
      setInput('')
      setPendingConfirmation(null)
      setCurrentSteps([])
      setHistoryError(false)
      setLoadingHistory(Boolean(sessionId))
    }
    if (sessionId) void loadSessionMessages(sessionId)
    const generation = historyGeneration
    return () => { generation.current++ }
  }, [loadSessionMessages, sessionId, cancel])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, currentThinking])

  useEffect(() => {
    if (!sessionId) {
      const lastId = sessionStorage.getItem(lastSessionKey)
      if (lastId) {
        navigate(`/chat/${lastId}`, { replace: true })
      }
    }
  }, [sessionId, navigate, lastSessionKey])

  const isLoading = loadingHistory || loading
  const blocked = isLoading || !!pendingConfirmation || historyError
  const canSend = !!input.trim() && !blocked && !unavailableModel

  const createThinkingHandler = useCallback(() => {
    const steps: string[] = []
    return (stage: string, content?: string, details?: Record<string, unknown>) => {
      if (!steps.includes(stage)) steps.push(stage)
      setCurrentSteps([...steps])
      setCurrentThinking(content || '')
      setCurrentStepDetails(current => [...current, formatThinkingDetail(stage, content, details)])
      if (details?.pending_action_id) {
        setPendingConfirmation({
          pendingActionId: String(details.pending_action_id),
          tool: details.tool ? String(details.tool) : undefined,
          content: content || undefined,
          inputPreview: details.input_preview ? String(details.input_preview) : undefined,
        })
      }
    }
  }, [formatThinkingDetail])

  const handleSend = useCallback(async (query: string) => {
    if (!query.trim() || blocked || unavailableModel) return

    setMusicReset(value => value + 1)
    const userMsg: Message = { role: 'user', content: query }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setCurrentThinking('')
    setCurrentSteps([])
    setCurrentStepDetails(['请求已发送，等待 Agent 开始执行...'])
    setShowThinking(false)
    setPendingConfirmation(null)

    await runStream({
      url: '/api/chat/agent/query/stream',
      body: {
        query,
        session_id: sessionId,
        prompt_type: selectedPromptType,
        context: contextSettings,
        ...(retrievalEnabled ? { rag_retrieval: ragRetrievalSettings } : {}),
        skill_ids: selectedSkillIds,
        tool_ids: [],
        ...(selectedModelId ? { model_config_id: selectedModelId } : {}),
      },
      handlers: {
        onThinking: createThinkingHandler(),
        onFirstResponse: () => setShowThinking(false),
        onSessionId: (sid) => sessionStorage.setItem(lastSessionKey, sid),
        onDone: (newSessionId) => {
          if (newSessionId) {
            sessionStorage.setItem(lastSessionKey, newSessionId)
          }
          if (newSessionId && newSessionId !== sessionId) {
            // Preserve a pending tool decision when this turn creates its own session.
            session.current = newSessionId
            navigate(`/chat/${newSessionId}`, { replace: true })
          } else if (sessionId) {
            void loadSessionMessages(sessionId)
          }
        },
        onError: (error) => {
          setMessages((prev) => [...prev, { role: 'assistant', content: `Error: ${error}` }])
        },
      },
    })
  }, [unavailableModel, retrievalEnabled, lastSessionKey, contextSettings, loadSessionMessages, blocked, ragRetrievalSettings, sessionId, selectedModelId, selectedPromptType, selectedSkillIds, runStream, navigate, createThinkingHandler])

  const handleConfirmAction = useCallback(async (confirmed: boolean) => {
    const pending = pendingConfirmation
    if (!pending || loading) return
    setPendingConfirmation(null)

    // 推入一条占位 assistant 消息，确认结果按 token 流式写入其中。
    setMessages((prev) => [...prev, { role: 'assistant', content: '' }])

    await runStream({
      url: '/api/chat/agent/confirm',
      body: {
        pending_action_id: pending.pendingActionId,
        session_id: sessionId,
        confirmed,
      },
      handlers: {
        onDone: () => {
          if (sessionId) void loadSessionMessages(sessionId)
        },
        onError: (error) => {
          setMessages((prev) => [...prev, { role: 'assistant', content: `Error: ${error}` }])
        },
      },
    })
  }, [pendingConfirmation, loading, sessionId, runStream, loadSessionMessages])

  const handleRegenerateMessage = useCallback(async (message: Message) => {
    if (!sessionId || !message.id || message.role !== 'assistant' || blocked || unavailableModel) return

    setMusicReset(value => value + 1)
    setCurrentThinking('')
    setCurrentSteps([])
    setCurrentStepDetails(['正在请求重新生成...'])
    setShowThinking(false)
    setMessages((prev) => prev.map((item) => (
      item.id === message.id ? { ...item, content: '' } : item
    )))

    const targetId = message.id

    await runStream({
      url: endpoints.regenerateSessionMessage(sessionId, targetId),
      regenerateMessageId: targetId,
      body: {
        prompt_type: selectedPromptType,
        context: contextSettings,
        ...(retrievalEnabled ? { rag_retrieval: ragRetrievalSettings } : {}),
        skill_ids: selectedSkillIds,
        tool_ids: [],
        ...(selectedModelId ? { model_config_id: selectedModelId } : {}),
      },
      handlers: {
        onThinking: createThinkingHandler(),
        onFirstResponse: () => setShowThinking(false),
        onError: (error) => {
          setMessages((prev) => prev.map((item) => (
            item.id === targetId ? { ...item, content: `Error: ${error}` } : item
          )))
        },
      },
    })
  }, [unavailableModel, retrievalEnabled, contextSettings, runStream, blocked, ragRetrievalSettings, selectedModelId, selectedPromptType, selectedSkillIds, sessionId, createThinkingHandler])

  const handleDeleteMessage = useCallback(async (message: Message) => {
    if (!sessionId || !message.id || blocked) return
    const mode = message.role === 'user' ? 'pair' : 'single'
    const confirmed = window.confirm(message.role === 'user' ? '确定删除这条提问及紧随其后的回答吗？' : '确定删除这条回答吗？')
    if (!confirmed) return
    try {
      const res = await sessionsApi.deleteMessage(sessionId, message.id, mode)
      const deletedIds = new Set(res.data?.deleted_ids || [])
      setMessages((prev) => prev.filter((item) => !item.id || !deletedIds.has(item.id)))
    } catch {
      setMessages((prev) => prev)
    }
  }, [blocked, sessionId])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend(input)
    }
  }

  const hasStreamingAssistant = loading && messages.length > 0 && messages[messages.length - 1].role === 'assistant'

  const empty = !messages.length && !isLoading && !historyError
  const questionIcons = [ListChecks, PenLine, Lightbulb]
  return (
    <div className={'chat-desk' + (empty ? ' empty' : '')}>
      <header className="chat-top">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="shrink-0 font-semibold">{t('nav.chat')}</h1>
          <div className="choice">
              <select
                value={selectedModelId}
                onChange={(e) => setSelectedModelId(e.target.value)}
                aria-label={t('desk.model')} disabled={loading}
              >
                <option value="system-default">系统默认</option>
                {unavailableModel && <option disabled value={selectedModelId}>{t('workbench.inactive')}</option>}
                {modelConfigs.map((config) => (
                  <option key={config.id} value={config.id}>
                    {[config.provider, config.model_name].filter(Boolean).join(' / ') || '未命名模型'}
                    {config.is_default ? '（默认）' : ''}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} />
          </div>
        </div>
        <div className="flex items-center gap-2">
          {enabled(config, 'sessions') && !config.hidden?.includes('sessions') &&
            <button className="icon-action" aria-label={t('nav.sessions')} title={t('nav.sessions')} onClick={() => navigate('/sessions')}><History size={18} /></button>}
          <button className="quiet-action" aria-label={t('chat.newSession')} disabled={loading || !!pendingConfirmation} onClick={() => {
            setMusicReset(value => value + 1)
            sessionStorage.removeItem(lastSessionKey)
            setMessages([])
            setInput('')
            navigate('/chat')
            composer.current?.focus()
          }}><Plus size={17} /><span>{t('chat.newSession')}</span></button>
        </div>
      </header>
      <div className="chat-body">
        {empty ? <ChatWelcome /> : <div className="chat-log">
          <div className="chat-width space-y-6">
            {loadingHistory && <div role="status" className="flex justify-center"><Loader2 size={20} className="animate-spin" /></div>}
            {historyError && sessionId && <div role="alert" className="panel flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
              {t('desk.historyFailed')}
              <button className="quiet-action" onClick={() => void loadSessionMessages(sessionId)}>{t('workbench.retry')}</button>
            </div>}
          {messages.map((msg, i) => (
            <div key={msg.id ?? i} className={`group flex gap-3 ${msg.role === 'user' ? 'justify-end' : ''}`}>
              {msg.role === 'assistant' && (
                <div className="w-8 h-8 rounded-lg bg-[var(--color-accent-bg)] flex items-center justify-center shrink-0">
                  <DokiMark size={20} />
                </div>
              )}
              <div className={`min-w-0 max-w-[85%] ${msg.role === 'user' ? 'order-first' : ''}`}>
                {msg.role === 'user' ? (
                  <div className="space-y-1">
                    <div className="px-4 py-2.5 rounded-2xl bg-[var(--color-accent)] text-white text-sm">
                      {msg.content}
                    </div>
                    {msg.id && (
                      <div className="flex justify-end opacity-70 hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => void handleDeleteMessage(msg)}
                          disabled={blocked}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--color-text-tertiary)] hover:text-[var(--color-danger)] disabled:opacity-50"
                          title="删除"
                        >
                          <Trash2 size={13} />
                          删除
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {i === messages.length - 1 && currentSteps.length > 0 && (
                      <div className="mb-3">
                        <div className="bg-[var(--color-card)] rounded-lg border border-[var(--color-border)] overflow-hidden">
                          <button
                            onClick={() => setShowThinking(!showThinking)}
                            className="flex items-center gap-2 px-4 py-2.5 text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] w-full text-left"
                          >
                            {showThinking ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            {t('chat.thinkingSteps')}
                          </button>
                          {showThinking && currentStepDetails.length > 0 && (
                            <div className="px-4 pb-3 space-y-1">
                              {currentStepDetails.map((detail, detailIndex) => (
                                <p key={`${detailIndex}-${detail}`} className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                                  {detail}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    <div className={`prose prose-sm max-w-none markdown-body${theme === 'dark' ? ' prose-invert' : ''}`}>
                      <ChatMarkdown>{msg.content}</ChatMarkdown>
                    </div>
                    {hasStreamingAssistant && i === messages.length - 1 && (
                      <div className="flex gap-1 mt-3">
                        <span className="w-2 h-2 rounded-full bg-[var(--color-accent)] animate-bounce" style={{ animationDelay: '0ms' }} />
                        <span className="w-2 h-2 rounded-full bg-[var(--color-accent)] animate-bounce" style={{ animationDelay: '150ms' }} />
                        <span className="w-2 h-2 rounded-full bg-[var(--color-accent)] animate-bounce" style={{ animationDelay: '300ms' }} />
                      </div>
                    )}
                    {msg.id && (
                      <div className="mt-2 flex justify-end gap-1 opacity-70 hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => void handleRegenerateMessage(msg)}
                          disabled={blocked}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--color-text-tertiary)] hover:text-[var(--color-accent)] disabled:opacity-50"
                          title="重新生成"
                        >
                          <RefreshCw size={13} />
                          刷新
                        </button>
                        <button
                          onClick={() => void handleDeleteMessage(msg)}
                          disabled={blocked}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--color-text-tertiary)] hover:text-[var(--color-danger)] disabled:opacity-50"
                          title="删除"
                        >
                          <Trash2 size={13} />
                          删除
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
              {msg.role === 'user' && (
                <div className="w-8 h-8 rounded-lg bg-[var(--color-bg-tertiary)] flex items-center justify-center shrink-0">
                  <User size={16} className="text-[var(--color-text-secondary)]" />
                </div>
              )}
            </div>
          ))}

          {loading && !hasStreamingAssistant && (
            <div className="flex gap-3">
              <div className="w-8 h-8 rounded-lg bg-[var(--color-accent-bg)] flex items-center justify-center shrink-0">
                <DokiMark size={20} />
              </div>
              <div className="space-y-2 flex-1">
                {currentStepDetails.length > 0 && (
                  <div className="bg-[var(--color-card)] rounded-lg border border-[var(--color-border)] overflow-hidden">
                    <button
                      onClick={() => setShowThinking(!showThinking)}
                      className="flex items-center gap-2 px-4 py-2.5 text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] w-full text-left"
                    >
                      {showThinking ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      {t('chat.thinkingSteps')}
                    </button>
                    {showThinking && (
                      <div className="px-4 pb-3 space-y-1">
                        {currentStepDetails.map((detail, detailIndex) => (
                          <p key={`${detailIndex}-${detail}`} className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                            {detail}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <div className="flex gap-1">
                  <span className="w-2 h-2 rounded-full bg-[var(--color-accent)] animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 rounded-full bg-[var(--color-accent)] animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 rounded-full bg-[var(--color-accent)] animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          )}

            <div ref={messagesEndRef} />
          </div>
        </div>}
        <div className="chat-width composer-wrap">
          {pendingConfirmation && (
            <div className="mb-3 rounded-lg border border-amber-400/60 bg-amber-50 dark:bg-amber-950/30 p-3">
              <div className="flex items-start gap-2">
                <ShieldAlert size={18} className="text-amber-600 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-[var(--color-text)]">
                    {pendingConfirmation.content || '该操作属于高风险，需要你确认后才会执行。'}
                  </p>
                  {pendingConfirmation.inputPreview && (
                    <p className="mt-1 text-xs text-[var(--color-text-secondary)] break-all">
                      {pendingConfirmation.tool ? `${pendingConfirmation.tool} · ` : ''}{pendingConfirmation.inputPreview}
                    </p>
                  )}
                  <div className="mt-2 flex gap-2">
                    <button
                      onClick={() => handleConfirmAction(true)}
                      disabled={isLoading}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-md bg-red-600 text-white text-xs hover:bg-red-700 disabled:opacity-40 transition-colors"
                    >
                      <Check size={14} /> 确认执行
                    </button>
                    <button
                      onClick={() => handleConfirmAction(false)}
                      disabled={isLoading}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-md border border-[var(--color-border)] text-[var(--color-text)] text-xs hover:bg-[var(--color-bg-hover)] disabled:opacity-40 transition-colors"
                    >
                      <X size={14} /> 取消
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
          {unavailableModel && <p role="alert" className="mb-2 text-sm text-[var(--color-danger)]">{t('workbench.inactive')}</p>}
          <div className="composer">
            <textarea ref={composer} value={input} onChange={event => setInput(event.target.value)}
              onKeyDown={handleKeyDown} placeholder={t('chat.input')} aria-label={t('chat.input')} rows={2} />
            <div className="compose-bar">
              <div className="choice">
              <select
                value={selectedPromptType}
                onChange={(e) => setSelectedPromptType(e.target.value)}
                aria-label={t('desk.mode')}
              >
                {promptModes.map((mode) => (
                  <option key={mode.value} value={mode.value}>{mode.label}</option>
                ))}
              </select>
                <ChevronDown size={13} />
              </div>
              {skillsEnabled && <button className="compose-chip" onClick={() => setShowToolPanel(true)}
                aria-label={t('nav.skills')}><Wrench size={15} /><span>{t('nav.skills')}</span>{selectedSkillIds.length > 0 && <b>{selectedSkillIds.length}</b>}</button>}
              <button className="compose-chip" onClick={() => setShowContextPanel(true)} aria-label={t('desk.strategy')}>
                <SlidersHorizontal size={15} /><span>{t('desk.strategy')}</span>
              </button>
              <button className="chat-send" aria-label={t('chat.send')} onClick={() => void handleSend(input)} disabled={!canSend}>
                {loading ? <Loader2 size={17} className="animate-spin" /> : <ArrowUp size={20} strokeWidth={2.4} />}
              </button>
            </div>
          </div>
          {enabled(config, 'music') && !isLoading && !pendingConfirmation && (
            <div className="chat-local">
              <MusicChatCard key={JSON.stringify([owner, sessionId, selectedModelId, musicReset])} modelId={config.confirmation === 'block' || unavailableModel ? undefined : selectedModelId} sessionId={sessionId} />
            </div>
          )}
          {empty && !input && <div className="prompt-grid">
            {quickQuestions.map((q, i) => {
              const Icon = questionIcons[i]
              const prompt = t('desk.example' + i, { defaultValue: q })
              return <button key={q} onClick={() => { setInput(prompt); composer.current?.focus() }}>
                <Icon size={18} /><span>{prompt}</span>
              </button>
            })}
          </div>}
        </div>
      </div>
      <Dialog.Root open={showContextPanel || showToolPanel} onOpenChange={open => {
        if (!open) { setShowContextPanel(false); setShowToolPanel(false) }
      }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30" />
          <Dialog.Content className="chat-options" aria-describedby={undefined}>
            <div className="flex items-center justify-between">
              <Dialog.Title className="font-semibold">{showToolPanel ? t('nav.skills') : t('desk.strategy')}</Dialog.Title>
              <Dialog.Close className="icon-action" aria-label={t('desk.close')}><X size={18} /></Dialog.Close>
            </div>
            {showToolPanel ? <div>
                  {skills.length === 0 && tools.length === 0 ? (
                    <div className="text-xs text-[var(--color-text-secondary)]">
                      {skillCatalogLoaded ? skillCatalogError || '暂无可用 Skill。' : '正在加载 Skill...'}
                    </div>
                  ) : (
                    <>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--color-text)]">Skill</span>
                      <span className="text-[var(--color-text-secondary)]">
                        已启用 {selectedSkillIds.length} / {skills.length}
                      </span>
                    </div>
                    {skills.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
                          <span>技能</span>
                          <button
                            type="button"
                            onClick={() => setSelectedSkillIds(skills.map((skill) => skill.id))}
                            className="text-[var(--color-accent)] hover:underline"
                          >
                            全选
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {skills.map((skill) => {
                            const active = selectedSkillIds.includes(skill.id)
                            const toolLabels = skill.tool_ids
                              .map((toolId) => toolsById[toolId]?.label)
                              .filter(Boolean)
                              .join(' / ')
                            return (
                              <button
                                key={skill.id}
                                type="button"
                                onClick={() => toggleSkill(skill.id)}
                                title={`${skill.description}${toolLabels ? `\n工具: ${toolLabels}` : ''}`}
                                className={`px-2.5 py-1.5 rounded-md border text-xs transition-colors ${
                                  active
                                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-bg)] text-[var(--color-accent)]'
                                    : 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text-secondary)] hover:border-[var(--color-accent)]'
                                }`}
                              >
                                {skill.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                    </>
                  )}
            </div> : <div className="space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--color-text)]">上下文长度</span>
                      <span className="text-[var(--color-text-secondary)]">按 token 估算裁剪</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { value: 'auto', label: 'Auto' },
                        { value: 'low', label: '低' },
                        { value: 'medium', label: '中' },
                        { value: 'high', label: '高' },
                        { value: 'custom', label: '自定义' },
                        { value: 'current_only', label: '仅当前' },
                      ].map((mode) => {
                        const active = contextSettings.mode === mode.value
                        return (
                          <button
                            key={mode.value}
                            type="button"
                            onClick={() => setContextSettings((current) => ({
                              ...current,
                              mode: mode.value as ContextMode,
                              max_tokens: mode.value === 'low'
                                ? 2000
                                : mode.value === 'medium'
                                  ? 4000
                                  : mode.value === 'high'
                                    ? 8000
                                    : current.max_tokens,
                            }))}
                            className={`h-8 rounded-md border text-xs transition-colors ${
                              active
                                ? 'border-[var(--color-accent)] bg-[var(--color-accent-bg)] text-[var(--color-accent)]'
                                : 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text-secondary)] hover:border-[var(--color-accent)]'
                            }`}
                          >
                            {mode.label}
                          </button>
                        )
                      })}
                    </div>
                    {contextSettings.mode === 'auto' && (
                      <label className="block space-y-1 text-xs text-[var(--color-text-secondary)]">
                        <span>最大 token</span>
                        <input
                          type="number"
                          min={1}
                          step={500}
                          value={contextSettings.max_tokens || ''}
                          onChange={(e) => setContextSettings((current) => ({
                            ...current,
                            max_tokens: e.target.value === '' ? 0 : Math.max(1, Number(e.target.value) || 0),
                          }))}
                          className="h-8 w-full px-2 rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] text-xs text-[var(--color-text)]"
                        />
                      </label>
                    )}
                    {contextSettings.mode === 'custom' && (
                      <label className="block space-y-1 text-xs text-[var(--color-text-secondary)]">
                        <span>保留最近对话轮数</span>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={contextSettings.recent_turns || ''}
                          onChange={(e) => setContextSettings((current) => ({
                            ...current,
                            recent_turns: e.target.value === '' ? 0 : Math.max(1, Number(e.target.value) || 0),
                          }))}
                          className="h-8 w-full px-2 rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] text-xs text-[var(--color-text)]"
                        />
                      </label>
                    )}
                  </div>

                  {retrievalEnabled && <div className="space-y-3 border-t border-[var(--color-border)] pt-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--color-text)]">RAG 检索</span>
                      <span className="text-[var(--color-text-secondary)]">控制检索与摘要数量</span>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {[
                        { value: 'auto', label: 'Auto' },
                        { value: 'low', label: '低' },
                        { value: 'medium', label: '中' },
                        { value: 'high', label: '高' },
                        { value: 'custom', label: '自定义' },
                      ].map((mode) => {
                        const active = ragRetrievalSettings.mode === mode.value
                        return (
                          <button
                            key={mode.value}
                            type="button"
                            onClick={() => setRagRetrievalSettings((current) => ({
                              ...current,
                              mode: mode.value as RagRetrievalMode,
                              knowledge_k: mode.value === 'low'
                                ? 4
                                : mode.value === 'medium'
                                  ? 6
                                  : mode.value === 'high'
                                    ? 10
                                    : current.knowledge_k,
                              note_k: mode.value === 'low'
                                ? 2
                                : mode.value === 'medium'
                                  ? 3
                                  : mode.value === 'high'
                                    ? 5
                                    : current.note_k,
                              summary_k: mode.value === 'low'
                                ? 2
                                : mode.value === 'medium'
                                  ? 3
                                  : mode.value === 'high'
                                    ? 5
                                    : current.summary_k,
                            }))}
                            className={`h-8 rounded-md border text-xs transition-colors ${
                              active
                                ? 'border-[var(--color-accent)] bg-[var(--color-accent-bg)] text-[var(--color-accent)]'
                                : 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text-secondary)] hover:border-[var(--color-accent)]'
                            }`}
                          >
                            {mode.label}
                          </button>
                        )
                      })}
                    </div>
                    {ragRetrievalSettings.mode === 'custom' && (
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { key: 'knowledge_k', label: '知识库', max: 20 },
                          { key: 'note_k', label: '笔记', max: 20 },
                          { key: 'summary_k', label: '摘要', max: 8 },
                        ].filter(item => item.key !== 'note_k' || enabled(config, 'notes')).map((item) => (
                          <label key={item.key} className="block space-y-1 text-xs text-[var(--color-text-secondary)]">
                            <span>{item.label}</span>
                            <input
                              type="number"
                              min={1}
                              max={item.max}
                              value={ragRetrievalSettings[item.key as keyof RagRetrievalSettings] || ''}
                              onChange={(e) => setRagRetrievalSettings((current) => ({
                                ...current,
                                [item.key]: e.target.value === '' ? 0 : Math.max(1, Math.min(item.max, Number(e.target.value) || 0)),
                              }))}
                              className="h-8 w-full px-2 rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] text-xs text-[var(--color-text)]"
                            />
                          </label>
                        ))}
                      </div>
                    )}
                  </div>}
            </div>}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}
