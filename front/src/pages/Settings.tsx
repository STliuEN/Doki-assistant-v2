import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Sun, Moon, Languages, PanelsTopLeft, Music2, Palette } from 'lucide-react'
import { useThemeStore } from '../stores/useThemeStore'
import { useLanguageStore } from '../stores/useLanguageStore'
import MusicAccessPanel from '../features/music/MusicAccessPanel'
import WorkbenchSettings from '../features/workbench/WorkbenchSettings'
import i18n from '../i18n'

export default function Settings() {
  const { t } = useTranslation()
  const { theme, setTheme } = useThemeStore()
  const { lang, setLang } = useLanguageStore()

  const handleLangChange = (newLang: 'zh-CN' | 'en-US') => {
    setLang(newLang)
    i18n.changeLanguage(newLang)
  }

  const [section, setSection] = useState('workbench')
  const sections = [
    { id: 'workbench', name: t('workbench.title'), Icon: PanelsTopLeft },
    { id: 'music', name: t('music.access'), Icon: Music2 },
    { id: 'appearance', name: t('settings.appearance'), Icon: Palette },
  ]

  return (
    <div className="page-frame preferences">
      <h1 className="page-title mb-7">{t('settings.title')}</h1>
      <div className="preferences-grid">
        <nav aria-label={t('settings.title')}>
          {sections.map(({ id, name, Icon }) => (
            <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)}>
              <Icon size={16} />{name}
            </button>
          ))}
        </nav>
        <div hidden={section !== 'workbench'}><WorkbenchSettings /></div>
        {section === 'music' && <MusicAccessPanel settings />}
        {section === 'appearance' && (
          <section className="personalize">
            <h2 className="text-base font-semibold">{t('settings.appearance')}</h2>
            <div>
              <h3>{t('settings.theme')}</h3>
              <div>
                {(['light', 'dark'] as const).map(value => (
                  <button key={value} aria-pressed={theme === value} onClick={() => setTheme(value)}>
                    {value === 'light' ? <Sun size={16} /> : <Moon size={16} />}{t('settings.' + value)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h3><Languages size={17} />{t('settings.language')}</h3>
              <div>
                {(['zh-CN', 'en-US'] as const).map(value => (
                  <button key={value} aria-pressed={lang === value} onClick={() => handleLangChange(value)}>
                    {value === 'zh-CN' ? '中文' : 'English'}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
