import { lazy, Suspense } from 'react'
import type { RouteObject } from 'react-router-dom'
import { ModulePage, WorkbenchHome } from '../features/workbench/WorkbenchProvider'
import MainLayout from '../layouts/MainLayout'
import AuthLayout from '../layouts/AuthLayout'
import LoadingSkeleton from '../components/common/LoadingSkeleton'

const Login = lazy(() => import('../pages/Login'))
const Register = lazy(() => import('../pages/Register'))
const NoteList = lazy(() => import('../pages/NoteList'))
const NoteEditor = lazy(() => import('../pages/NoteEditor'))
const AIChat = lazy(() => import('../pages/AIChat'))
const RealtimeTranslate = lazy(() => import('../pages/RealtimeTranslate'))
const Sessions = lazy(() => import('../pages/Sessions'))
const KnowledgeBase = lazy(() => import('../pages/KnowledgeBase'))
const SkillManager = lazy(() => import('../pages/SkillManager'))
const ToolManager = lazy(() => import('../pages/ToolManager'))
const Music = lazy(() => import('../pages/Music'))
const MemoryCenter = lazy(() => import('../pages/MemoryCenter'))
const Profile = lazy(() => import('../pages/Profile'))
const ModelSettings = lazy(() => import('../pages/ModelSettings'))
const Settings = lazy(() => import('../pages/Settings'))
const AboutUs = lazy(() => import('../pages/AboutUs'))

const LazyLoad = ({ children }: { children: React.ReactNode }) => (
  <Suspense fallback={<LoadingSkeleton />}>{children}</Suspense>
)

const routes: RouteObject[] = [
  {
    path: '/login',
    element: <AuthLayout />,
    children: [{ index: true, element: <LazyLoad><Login /></LazyLoad> }],
  },
  {
    path: '/register',
    element: <AuthLayout />,
    children: [{ index: true, element: <LazyLoad><Register /></LazyLoad> }],
  },
  {
    path: '/',
    element: <MainLayout />,
    children: [
      { index: true, element: <WorkbenchHome /> },
      { path: 'notes', element: <ModulePage id="notes"><LazyLoad><NoteList /></LazyLoad></ModulePage> },
      { path: 'notes/:id', element: <ModulePage id="notes"><LazyLoad><NoteEditor /></LazyLoad></ModulePage> },
      { path: 'notes/new', element: <ModulePage id="notes"><LazyLoad><NoteEditor /></LazyLoad></ModulePage> },
      { path: 'chat', element: <ModulePage id="chat"><LazyLoad><AIChat /></LazyLoad></ModulePage> },
      { path: 'chat/:sessionId', element: <ModulePage id="chat"><LazyLoad><AIChat /></LazyLoad></ModulePage> },
      { path: 'translate', element: <ModulePage id="translate"><LazyLoad><RealtimeTranslate /></LazyLoad></ModulePage> },
      { path: 'sessions', element: <ModulePage id="sessions"><LazyLoad><Sessions /></LazyLoad></ModulePage> },
      { path: 'music', element: <ModulePage id="music"><LazyLoad><Music /></LazyLoad></ModulePage> },
      { path: 'memory', element: <ModulePage id="memory"><LazyLoad><MemoryCenter /></LazyLoad></ModulePage> },
      { path: 'knowledge', element: <ModulePage id="knowledge"><LazyLoad><KnowledgeBase /></LazyLoad></ModulePage> },
      { path: 'skills', element: <ModulePage id="skills"><LazyLoad><SkillManager /></LazyLoad></ModulePage> },
      { path: 'tools', element: <ModulePage id="tools"><LazyLoad><ToolManager /></LazyLoad></ModulePage> },
      { path: 'profile', element: <LazyLoad><Profile /></LazyLoad> },
      { path: 'model-settings', element: <LazyLoad><ModelSettings /></LazyLoad> },
      { path: 'settings', element: <LazyLoad><Settings /></LazyLoad> },
      { path: 'about', element: <LazyLoad><AboutUs /></LazyLoad> },
    ],
  },
]

export default routes
