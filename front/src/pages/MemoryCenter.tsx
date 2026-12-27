import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  Archive,
  Bell,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock3,
  FilePlus2,
  GraduationCap,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { memoryApi } from '../api/memory'
import type { MemoryItem, MemoryPayload, MemoryQuestion, MemoryType } from '../types/api'
import EmptyState from '../components/common/EmptyState'

type FilterKey = 'today' | 'active' | 'review' | 'task' | 'memo' | 'done'

const filterOptions: { key: FilterKey; label: string }[] = [
  { key: 'today', label: '今日' },
  { key: 'active', label: '进行中' },
  { key: 'review', label: '复习' },
  { key: 'task', label: '事项' },
  { key: 'memo', label: '备忘' },
  { key: 'done', label: '已完成' },
]

const taskTypes: MemoryType[] = ['todo', 'reminder', 'long_term']

const typeLabels: Record<MemoryType, string> = {
  review: '复习',
  todo: '待办',
  reminder: '提醒',
  long_term: '长期事项',
  memo: '备忘',
}

const typeIcons: Record<MemoryType, typeof Circle> = {
  review: GraduationCap,
  todo: CheckCircle2,
  reminder: Bell,
  long_term: CalendarClock,
  memo: Clock3,
}

const initialForm: MemoryPayload = {
  type: 'memo',
  title: '',
  content: '',
  priority: 'medium',
  due_at: '',
}

function formatDate(value?: string | null) {
  if (!value) return '无时间'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

export default function MemoryCenter() {
  const [items, setItems] = useState<MemoryItem[]>([])
  const [filter, setFilter] = useState<FilterKey>('today')
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const createInFlight = useRef(false)
  const [form, setForm] = useState<MemoryPayload>(initialForm)
  const [quizNotes, setQuizNotes] = useState<Record<string, MemoryQuestion>>({})
  const [selectedAnswer, setSelectedAnswer] = useState<Record<string, string>>({})
  const [questionLoading, setQuestionLoading] = useState<string | null>(null)

  const filterRef = useRef<FilterKey>('today')
  const listRequest = useRef(0)
  const loadItems = useCallback(async () => {
    const next = filterRef.current
    const request = ++listRequest.current
    setLoading(true)
    try {
      const data = next === 'today' ? await memoryApi.today()
        : await memoryApi.list({
          status: next === 'done' ? 'done' : 'active',
          ...(next === 'review' || next === 'memo' ? { type: next } : {}),
        })
      if (request !== listRequest.current) return
      const memories = data.memories || []
      setItems(next === 'task' ? memories.filter(item => taskTypes.includes(item.type)) : memories)
    } catch {
      if (request !== listRequest.current) return
      setItems([])
      toast.error('加载记忆事项失败')
    } finally {
      if (request === listRequest.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadItems()
  }, [loadItems])

  const handleFilter = (key: FilterKey) => {
    filterRef.current = key
    setFilter(key)
    void loadItems()
  }

  const handleCreate = async () => {
    if (createInFlight.current) return
    if (!form.title.trim()) {
      toast.error('请填写标题')
      return
    }
    createInFlight.current = true
    setSaving(true)
    try {
      await memoryApi.create({
        ...form,
        due_at: form.due_at || undefined,
        content: form.content || '',
      })
      toast.success('记忆事项已创建')
      setForm(initialForm)
      setCreating(false)
      void loadItems()
    } catch {
      toast.error('创建失败')
    } finally {
      createInFlight.current = false
      setSaving(false)
    }
  }

  const pendingWrite = useRef(false)
  const [updating, setUpdating] = useState(false)
  const changeItem = async (action: () => Promise<unknown>, message: string) => {
    if (pendingWrite.current) return
    pendingWrite.current = true
    setUpdating(true)
    try {
      await action()
      toast.success(message)
      await loadItems()
    } catch {
      toast.error('操作失败，请重试')
    } finally {
      pendingWrite.current = false
      setUpdating(false)
    }
  }

  const handleComplete = (id: string) => changeItem(() => memoryApi.complete(id), '已完成')
  const handleReviewed = (id: string) => changeItem(() => memoryApi.reviewed(id), '已标记复习完成')
  const handlePostpone = (id: string) => changeItem(() => memoryApi.postpone(id, 1), '已延期 1 天')
  const handleArchive = (id: string) => changeItem(() => memoryApi.archive(id), '已归档')
  const handleDelete = (id: string) => {
    if (window.confirm('确定要删除这条记忆事项吗？')) void changeItem(() => memoryApi.delete(id), '已删除')
  }

  const handleStartQuiz = async (item: MemoryItem, refresh = false) => {
    if (questionLoading || (!refresh && quizNotes[item.id])) return
    setQuestionLoading(item.id)
    try {
      const question = await memoryApi.getReviewQuestion(item.id)
      setSelectedAnswer(previous => ({ ...previous, [item.id]: '' }))
      setQuizNotes((prev) => ({ ...prev, [item.id]: question }))
    } catch {
      toast.error('获取题目失败')
    } finally {
      setQuestionLoading(null)
    }
  }

  return (
    <div className="memory-workspace h-full flex flex-col bg-[var(--color-bg)]">
      <div className="shrink-0 border-b border-[var(--color-border)] bg-[var(--color-card)] px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="page-title">记忆中心</h1>
            <p className="mt-1 text-sm text-[var(--color-text-tertiary)]">复习、事项和备忘统一管理</p>
          </div>
          <button
            onClick={() => setCreating(true)}
            disabled={saving}
            className="primary-action"
          >
            <FilePlus2 size={16} />
            新建
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {filterOptions.map((item) => (
            <button
              key={item.key}
              onClick={() => handleFilter(item.key)}
              className={`rounded-md border px-3 py-1.5 text-sm ${
                filter === item.key
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent-bg)] text-[var(--color-accent)]'
                  : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {creating && (
        <div className="shrink-0 border-b border-[var(--color-border)] bg-[var(--color-card)] px-6 py-4">
          <fieldset disabled={saving} aria-busy={saving} aria-label="新建记忆事项" className="min-w-0">
            <div className="grid gap-3 memory-create">
              <select
                value={form.type}
                onChange={(event) => setForm((prev) => ({ ...prev, type: event.target.value as MemoryType }))}
                className="rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm"
              >
                {Object.entries(typeLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              <input
                value={form.title}
                onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
                placeholder="标题"
                className="rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm"
              />
              <input
                type="datetime-local"
                value={form.due_at || ''}
                onChange={(event) => setForm((prev) => ({ ...prev, due_at: event.target.value }))}
                className="rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm"
              />
              <select
                value={form.priority}
                onChange={(event) => setForm((prev) => ({ ...prev, priority: event.target.value as MemoryPayload['priority'] }))}
                className="rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm"
              >
                <option value="low">低优先级</option>
                <option value="medium">中优先级</option>
                <option value="high">高优先级</option>
              </select>
              <div className="flex gap-2">
                <button onClick={handleCreate} disabled={saving} className="primary-action">
                  {saving ? '保存中…' : '保存'}
                </button>
                <button onClick={() => setCreating(false)} className="rounded-md border border-[var(--color-border)] px-4 py-2 text-sm">取消</button>
              </div>
            </div>
            <textarea
              value={form.content || ''}
              onChange={(event) => setForm((prev) => ({ ...prev, content: event.target.value }))}
              placeholder="补充内容"
              rows={2}
              className="mt-3 w-full resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm"
            />
          </fieldset>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-6">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-[var(--color-text-tertiary)]">
            <Loader2 size={20} className="mr-2 animate-spin" />
            加载中...
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={<Clock3 size={48} />} message="没有符合条件的记忆事项" />
        ) : (
          <div className="space-y-3">
            {items.map((item) => {
              const Icon = typeIcons[item.type] || Clock3
              const question = quizNotes[item.id]
              const selected = selectedAnswer[item.id]
              return (
                <div key={item.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 basis-64">
                      <div className="flex items-center gap-2">
                        <Icon size={16} className="text-[var(--color-accent)]" />
                        <span className="rounded bg-[var(--color-bg-secondary)] px-2 py-0.5 text-xs text-[var(--color-text-secondary)]">
                          {typeLabels[item.type]}
                        </span>
                        <span className="text-xs text-[var(--color-text-tertiary)]">{formatDate(item.due_at || item.remind_at)}</span>
                      </div>
                      <h3 className="mt-2 text-base font-medium text-[var(--color-text)]">{item.title}</h3>
                      {item.content && (
                        <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[var(--color-text-secondary)]">{item.content}</p>
                      )}
                      {item.type === 'review' && (
                        <p className="mt-2 text-xs text-[var(--color-text-tertiary)]">
                          第 {item.review_count || 0} 次复习，当前间隔 {item.interval_days || 1} 天
                        </p>
                      )}
                    </div>
                    <fieldset disabled={updating} className="flex flex-wrap gap-2 min-w-0 disabled:opacity-50">
                      {item.type === 'review' ? (
                        <>
                          <button
                            onClick={() => handleStartQuiz(item)}
                            className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs hover:bg-[var(--color-bg-secondary)]"
                          >
                            {questionLoading === item.id ? <Loader2 size={12} className="inline animate-spin" /> : '题目'}
                          </button>
                          <button onClick={() => handleReviewed(item.id)} className="rounded-md bg-[var(--color-success)] px-3 py-1.5 text-xs text-white">
                            已复习
                          </button>
                        </>
                      ) : (
                        <button onClick={() => handleComplete(item.id)} className="rounded-md bg-[var(--color-success)] px-3 py-1.5 text-xs text-white">
                          完成
                        </button>
                      )}
                      <button onClick={() => handlePostpone(item.id)} className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs hover:bg-[var(--color-bg-secondary)]">
                        延期
                      </button>
                      <button onClick={() => handleArchive(item.id)} className="rounded-md border border-[var(--color-border)] p-1.5 hover:bg-[var(--color-bg-secondary)]" title="归档">
                        <Archive size={14} />
                      </button>
                      <button onClick={() => handleDelete(item.id)} className="rounded-md border border-[var(--color-border)] p-1.5 text-[var(--color-danger)] hover:bg-[var(--color-bg-secondary)]" title="删除">
                        <Trash2 size={14} />
                      </button>
                    </fieldset>
                  </div>

                  {question && (
                    <div className="mt-4 rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-[var(--color-text)]">{question.question}</p>
                        <button
                          disabled={!!questionLoading}
                          onClick={() => void handleStartQuiz(item, true)}
                          className="text-[var(--color-text-tertiary)] hover:text-[var(--color-text)]"
                          title="重新生成"
                        >
                          <RefreshCw size={14} />
                        </button>
                      </div>
                      <div className="mt-3 grid gap-2 md:grid-cols-2">
                        {question.choices.map((choice) => {
                          const active = selected === choice
                          const correct = selected && choice === question.answer
                          const wrong = active && choice !== question.answer
                          return (
                            <button
                              key={choice}
                              onClick={() => setSelectedAnswer((prev) => ({ ...prev, [item.id]: choice }))}
                              className={`rounded-md border px-3 py-2 text-left text-sm ${
                                correct
                                  ? 'border-[var(--color-success)] bg-[var(--color-success-bg)] text-[var(--color-success)]'
                                  : wrong
                                    ? 'border-[var(--color-danger)] bg-[var(--color-danger-bg)] text-[var(--color-danger)]'
                                    : 'border-[var(--color-border)] hover:bg-[var(--color-bg-secondary)]'
                              }`}
                            >
                              {choice}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
