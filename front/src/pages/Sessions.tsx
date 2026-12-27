import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Plus, MessageSquare, Trash2, Search } from 'lucide-react'
import { sessionsApi } from '../api/sessions'
import { useWorkbench } from '../features/workbench/context'
import type { ChatSession } from '../types/api'
import EmptyState from '../components/common/EmptyState'
import ConfirmDialog from '../components/common/ConfirmDialog'

export default function Sessions() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { owner: userId } = useWorkbench()
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [filter, setFilter] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState<ChatSession | null>(null)

  useEffect(() => {
    let active = true
    sessionsApi.list(userId).then(res => {
      if (active) setSessions(res.data?.sessions ?? [])
    }).catch(() => {
      if (active) setFailed(true)
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [userId, attempt])

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await sessionsApi.delete(deleteTarget.id)
      const lastKey = userId + ':lastSessionId'
      if (sessionStorage.getItem(lastKey) === deleteTarget.id) sessionStorage.removeItem(lastKey)
      setSessions(items => items.filter(item => item.id !== deleteTarget.id))
    } catch {
      toast.error('删除会话失败')
    }
    setDeleteTarget(null)
  }

  const start = () => {
    sessionStorage.removeItem(userId + ':lastSessionId')
    navigate('/chat')
  }
  const matching = sessions.filter(item => (item.title || t('chat.newSession')).toLowerCase().includes(filter.trim().toLowerCase()))
    .sort((a, b) => Date.parse(b.updated_at || b.created_at) - Date.parse(a.updated_at || a.created_at))
  const today = new Date().toDateString()
  const isToday = (session: ChatSession) => new Date(session.updated_at || session.created_at).toDateString() === today

  return (
    <div className="page-frame max-w-4xl">
      <div className="page-top">
        <h1 className="page-title">{t('nav.sessions')}</h1>
        <button onClick={start} className="primary-action"><Plus size={16} />{t('chat.newSession')}</button>
      </div>
      <label className="panel flex items-center gap-3 px-4 py-3 text-sm text-[var(--color-text-secondary)] focus-within:border-[var(--color-accent)]">
        <Search size={17} />
        <input type="search" className="w-full bg-transparent outline-none" aria-label={t('desk.searchSessions')}
          placeholder={t('desk.searchSessions')} value={filter} onChange={e => setFilter(e.target.value)} />
      </label>
      {loading ? <div role="status" className="mt-6 h-20 animate-pulse rounded-xl bg-[var(--color-bg-tertiary)]" />
        : failed ? <div role="alert" className="page-top mt-6">{t('desk.historyFailed')}
          <button className="quiet-action" onClick={() => { setFailed(false); setLoading(true); setAttempt(n => n + 1) }}>{t('workbench.retry')}</button></div>
        : !matching.length ? <EmptyState icon={<MessageSquare size={36} />} message={t(sessions.length ? 'desk.noMatch' : 'desk.noSessions')} />
        : [true, false].map(recent => {
          const items = matching.filter(item => isToday(item) === recent)
          return items.length > 0 && <section className="mt-8" key={String(recent)}>
            <h2 className="mb-3 text-sm text-[var(--color-text-secondary)]">{t(recent ? 'desk.newDay' : 'desk.older')} · {items.length}</h2>
            <div className="panel divide-y divide-[var(--color-border-light)]">
              {items.map(item => <div key={item.id} className="flex items-center gap-3 px-3">
                <button className="flex min-w-0 flex-1 items-center gap-3 py-4 pl-1 text-left hover:text-[var(--color-accent)]" onClick={() => {
                  sessionStorage.setItem(userId + ':lastSessionId', item.id)
                  navigate('/chat/' + item.id)
                }}>
                  <MessageSquare className="shrink-0 text-[var(--color-accent)]" size={17} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{item.title || t('chat.newSession')}</span>
                    <time className="text-xs text-[var(--color-text-secondary)]">{new Date(item.updated_at || item.created_at).toLocaleString(i18n.language, {month:'short', day:'numeric', hour:'2-digit',minute:'2-digit'})}</time>
                  </span>
                </button>
                <button className="icon-action hover:text-[var(--color-danger)]" aria-label={t('note.delete') + ' ' + item.title} onClick={() => setDeleteTarget(item)}>
                  <Trash2 size={16} />
                </button>
              </div>)}
            </div>
          </section>
        })}
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={() => setDeleteTarget(null)}
        title={t('common.confirm')}
        message={t('desk.removeSession')}
        variant="danger"
        confirmText={t('note.delete')}
        onConfirm={handleDelete}
      />
    </div>
  )
}
