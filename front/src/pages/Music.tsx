import { Music2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import MusicAccessPanel from '../features/music/MusicAccessPanel'

export default function Music() {
  const { t } = useTranslation()
  return (
    <div className="page-frame studio text-sm text-[var(--color-text)]">
      <header className="page-top">
        <div>
          <p className="page-kicker"><Music2 size={15} /> Song Studio Hub</p>
          <h1 className="page-title">{t('nav.music')}</h1>
        </div>
        <span className="studio-state">{t('music.readOnly')}</span>
      </header>
      <MusicAccessPanel />
    </div>
  )
}
