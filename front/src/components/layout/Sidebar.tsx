import { NavLink, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  PanelLeftClose, PanelLeftOpen, FileText, History, Info, Languages, Library, LogOut, MessageSquare,
  AudioLines, NotebookTabs, Settings, SlidersHorizontal, Wrench, Blocks, X, Moon, Sun, type LucideIcon,
} from 'lucide-react'
import { useUserStore } from '../../stores/useUserStore'
import { useThemeStore } from '../../stores/useThemeStore'
import { useWorkbench, visible } from '../../features/workbench/context'
import { authApi } from '../../api/auth'
import DokiMark from '../common/DokiMark'

const icons = {
  chat: MessageSquare, translate: Languages, sessions: History, skills: Blocks,
  tools: Wrench, memory: NotebookTabs, notes: FileText, knowledge: Library, music: AudioLines,
}

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
  onClose?: () => void
}

export default function Sidebar({ collapsed, onToggle, onClose }: SidebarProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { config } = useWorkbench()
  const logout = useUserStore(s => s.logout)
  const username = useUserStore(s => s.userInfo?.username) || t('nav.profile')
  const { theme, toggleTheme } = useThemeStore()
  const toggle = t(collapsed ? 'nav.expand' : 'nav.collapse')
  const mode = t(theme === 'dark' ? 'settings.light' : 'settings.dark')
  const ToggleIcon = onClose ? X : collapsed ? PanelLeftOpen : PanelLeftClose

  async function signOut() {
    try { await authApi.logout() } finally {
      logout()
      navigate('/login', { replace: true })
    }
  }

  function link(path: string, Icon: LucideIcon) {
    const label = t(path === 'model-settings' ? 'nav.modelSettings' : 'nav.' + path)
    return (
      <NavLink key={path} to={'/' + path} onClick={onClose} className="rail-link" title={collapsed ? label : undefined} aria-label={label}>
        <Icon size={18} strokeWidth={1.8} />{!collapsed && <span>{label}</span>}
      </NavLink>
    )
  }

  return (
    <aside className={'doki-rail' + (collapsed ? ' compact' : '') + (onClose ? ' mobile' : '')}>
      <div className="flex h-16 shrink-0 items-center justify-between px-1">
        {!collapsed && <div className="flex items-center gap-2 px-1"><DokiMark /><strong className="text-[22px] tracking-tight">Doki</strong></div>}
        <button className="icon-action" title={toggle} aria-label={toggle} onClick={onToggle}><ToggleIcon size={18} /></button>
      </div>
      <nav className="flex-1 space-y-1 py-3" aria-label={t('workbench.title')}>
        {!collapsed && <p className="rail-label">{t('workbench.title')}</p>}
        {visible(config).map(id => link(id, icons[id]))}
      </nav>
      <div className="space-y-1 border-t border-[var(--color-border)] py-3">
        {link('model-settings', SlidersHorizontal)}
        {link('settings', Settings)}
        {link('about', Info)}
      </div>
      <div className="account-line">
        <NavLink to="/profile" onClick={onClose} title={t('nav.profile')} aria-label={t('nav.profile')} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 hover:bg-[var(--color-bg-tertiary)]">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--color-accent-bg)] text-sm font-semibold text-[var(--color-accent)]">{Array.from(username)[0]?.toUpperCase()}</span>
          {!collapsed && <span className="truncate text-sm font-medium">{username}</span>}
        </NavLink>
        <button className="icon-action" aria-label={mode} title={mode} onClick={toggleTheme}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
        <button className="icon-action" aria-label={t('nav.logout')} title={t('nav.logout')} onClick={() => void signOut().catch(() => {})}><LogOut size={17} /></button>
      </div>
    </aside>
  )
}
