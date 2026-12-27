import * as Dialog from '@radix-ui/react-dialog'
import { Menu } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import DokiMark from '../components/common/DokiMark'
import { useEffect, useState } from 'react'
import { Outlet, Navigate } from 'react-router-dom'
import { WorkbenchProvider } from '../features/workbench/WorkbenchProvider'
import Sidebar from '../components/layout/Sidebar'
import { useUserStore } from '../stores/useUserStore'
import { restoreSession } from '../api/client'

export default function MainLayout() {
  const isLogin = useUserStore((s) => s.isLogin)
  const owner = useUserStore(s => s.userInfo?.id || s.userInfo?.user_id || s.userInfo?.uuid)
  const { t } = useTranslation()
  const [drawer, setDrawer] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [restoring, setRestoring] = useState(!isLogin)

  useEffect(() => {
    if (!restoring) return
    let mounted = true
    void restoreSession().finally(() => { if (mounted) setRestoring(false) })
    return () => { mounted = false }
  }, [restoring])

  useEffect(() => {
    if (!drawer) return
    const wide = window.matchMedia('(min-width: 900px)')
    const close = () => { if (wide.matches) setDrawer(false) }
    wide.addEventListener('change', close)
    return () => wide.removeEventListener('change', close)
  }, [drawer])

  if (restoring) return <p role="status" className="p-6">正在恢复登录状态…</p>

  if (!isLogin || !owner) {
    return <Navigate to="/login" replace />
  }

  return (
    <WorkbenchProvider key={owner} owner={owner}>
      <div className="doki-shell">
        <Sidebar collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(value => !value)} />
        <header className="phone-bar">
          <Dialog.Root open={drawer} onOpenChange={setDrawer}>
            <Dialog.Trigger className="icon-action" aria-label={t('nav.expand')}><Menu size={20} /></Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30" />
              <Dialog.Content className="fixed inset-y-0 left-0 z-50 max-w-full" aria-describedby={undefined}>
                <Dialog.Title className="sr-only">{t('workbench.title')}</Dialog.Title>
                <Sidebar collapsed={false} onToggle={() => setDrawer(false)} onClose={() => setDrawer(false)} />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <DokiMark size={24} /><strong>Doki</strong>
        </header>
        <main className="doki-main">
          <Outlet />
        </main>
      </div>
    </WorkbenchProvider>
  )
}
