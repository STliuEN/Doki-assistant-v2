import { NavLink, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  Columns2,
  FileText,
  History,
  Info,
  Languages,
  Library,
  LogOut,
  MessageSquare,
  Music2,
  NotebookTabs,
  Settings,
  SlidersHorizontal,
  User,
  Wrench,
} from 'lucide-react'
import { useUserStore } from '../../stores/useUserStore'
import { useWorkbench, visible } from '../../features/workbench/context'
import { authApi } from '../../api/auth'

const icons = {
  chat: MessageSquare, translate: Languages, sessions: History, skills: Wrench,
  tools: SlidersHorizontal, memory: NotebookTabs, notes: FileText, knowledge: Library, music: Music2,
}

const bottomItems = [
  { path: '/profile', icon: User, labelKey: 'nav.profile' },
  { path: '/model-settings', icon: SlidersHorizontal, labelKey: 'nav.modelSettings' },
  { path: '/settings', icon: Settings, labelKey: 'nav.settings' },
  { path: '/about', icon: Info, labelKey: 'nav.about' },
]

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
}

export default function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { config } = useWorkbench()
  const logout = useUserStore((s) => s.logout)

  const navLabel = (key: string) => t(key)

  const handleLogout = async () => {
    try {
      await authApi.logout()
    } catch {
      // ignore
    }
    logout()
    navigate('/login')
  }

  return (
    <aside
      className={`flex flex-col border-r border-[var(--color-border)] bg-[var(--color-card)] shrink-0 transition-all duration-300 ${
        collapsed ? 'w-16' : 'w-60'
      }`}
    >
      <div className="flex items-center justify-between px-5 h-16">
        {!collapsed && (
          <h1 className="font-heading text-lg font-semibold text-[var(--color-text)] truncate">
            {t('app.name')}
          </h1>
        )}
        <button
          onClick={onToggle}
          className="p-1.5 rounded-md text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text)] transition-colors"
          title={collapsed ? t('nav.expand') : t('nav.collapse')}
        >
          <Columns2 size={18} className={`transition-transform duration-300 ${collapsed ? 'rotate-180' : ''}`} />
        </button>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-3 space-y-1">
        {visible(config).map(id => {
          const path = '/' + id
          const Icon = icons[id]
          const labelKey = 'nav.' + id
          return (
            <NavLink
              key={path}
              to={path}
              end={path === '/notes'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-colors ${
                  isActive
                    ? 'bg-[var(--color-accent-bg)] text-[var(--color-accent)] font-medium'
                    : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text)]'
                } ${collapsed ? 'justify-center' : ''}`
              }
              title={collapsed ? navLabel(labelKey) : undefined}
            >
              <Icon size={18} />
              {!collapsed && navLabel(labelKey)}
            </NavLink>
          )
        })}
      </nav>

      <div className="shrink-0 px-3 py-3 border-t border-[var(--color-border)] space-y-1">
        {bottomItems.map(({ path, icon: Icon, labelKey }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-colors ${
                isActive
                  ? 'bg-[var(--color-accent-bg)] text-[var(--color-accent)] font-medium'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text)]'
              } ${collapsed ? 'justify-center' : ''}`
            }
            title={collapsed ? navLabel(labelKey) : undefined}
          >
            <Icon size={18} />
            {!collapsed && navLabel(labelKey)}
          </NavLink>
        ))}
        <button
          onClick={handleLogout}
          className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm w-full text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-danger)] transition-colors ${
            collapsed ? 'justify-center' : ''
          }`}
          title={collapsed ? t('nav.logout') : undefined}
        >
          <LogOut size={18} />
          {!collapsed && t('nav.logout')}
        </button>
      </div>
    </aside>
  )
}
