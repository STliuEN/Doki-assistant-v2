import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowUpRight, BookOpen, ExternalLink, Languages, Library, MessagesSquare, Music, SlidersHorizontal } from 'lucide-react'
import DokiMark from '../components/common/DokiMark'
import '../layouts/account.css'

export default function AboutUs() {
  const { t } = useTranslation()
  const features = [
    [MessagesSquare, t('about.featureList.agent')],
    [Languages, t('about.featureList.translate')],
    [BookOpen, t('about.featureList.notesReview')],
    [Library, t('about.featureList.rag')],
    [SlidersHorizontal, t('about.featureList.skillsTools')],
    [Music, t('nav.music')],
  ] as const

  return (
    <div className="page-frame account-page">
      <header className="page-top">
        <h1 className="page-title">{t('about.title')}</h1>
        <a href="https://github.com/STliuEN/Doki-assistant-v2" target="_blank" rel="noopener noreferrer"
          className="quiet-action">{t('about.github')} <ExternalLink size={15} /></a>
      </header>
      <section className="panel account-panel">
        <div className="flex items-center gap-3">
          <DokiMark size={48} />
          <h2 className="font-heading text-2xl">{t('app.name')}</h2>
        </div>
        <p className="account-description">{t('about.description')}</p>
        <Link className="primary-action" to="/settings">{t('nav.settings')} <ArrowUpRight size={16} /></Link>
        <h3 className="account-section font-heading">{t('about.features')}</h3>
        <ul className="account-grid">
          {features.map(([Icon, title]) => (
            <li key={title} className="flex items-center gap-3">
              <Icon aria-hidden="true" className="shrink-0 text-[var(--color-accent)]" size={18} />{title}
            </li>
          ))}
        </ul>
        <h3 className="account-section font-heading">{t('about.techStack')}</h3>
        <ul className="flex flex-wrap gap-2">
          {['React', 'FastAPI', 'LangChain', 'Ollama', 'MySQL', 'Redis', 'ChromaDB'].map((tech) => (
            <li key={tech} className="rounded-lg px-3 py-1 text-xs bg-[var(--color-bg-secondary)]">{tech}</li>
          ))}
        </ul>
      </section>
    </div>
  )
}
