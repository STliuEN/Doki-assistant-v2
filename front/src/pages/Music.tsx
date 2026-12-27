import { Music2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import MusicAccessPanel from '../features/music/MusicAccessPanel'

export default function Music() {
  const { t } = useTranslation()
  return (
    <div className="mx-auto max-w-6xl px-5 py-8 text-sm text-[var(--color-text)] sm:px-8">
      <header className="mb-6 flex items-center gap-4">
        <div className="rounded-xl bg-[var(--color-accent-bg)] p-3 text-[var(--color-accent)]"><Music2 size={24} /></div>
        <div>
          <p className="text-xs tracking-widest text-[var(--color-text-secondary)]">SONG STUDIO HUB</p>
          <h1 className="font-heading text-2xl font-semibold">{t('nav.music')}</h1>
        </div>
        <span className="ml-auto text-xs text-[var(--color-text-secondary)]">{t('music.readOnly')}</span>
      </header>
      <MusicAccessPanel />
    </div>
  )
}
