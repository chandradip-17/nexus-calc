import { lazy, StrictMode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Link, Outlet, RouterProvider } from 'react-router-dom'
import { Compass } from 'lucide-react'
import './index.css'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { Shell } from './components/Shell.tsx'
import { btn, Empty, Loading, Toasts } from './components/ui.tsx'
import { useTheme, useTitle } from './lib/hooks.ts'
import { pages } from './lib/nav.ts'
import { toast } from './lib/store.ts'

const page = (load: () => Promise<{ default: React.ComponentType }>) => { const P = lazy(load); return <P /> }
function Root() { useTheme(); return <ErrorBoundary><Suspense fallback={<Loading />}><Outlet /></Suspense><Toasts /></ErrorBoundary> }
function NotFound() { useTitle('Page not found'); return <Empty icon={Compass} title="There is no page at this address" action={<Link className={btn('primary')} to="/calculator">Open the calculator</Link>}>It may have moved, or the link may have a typo.</Empty> }

const router = createBrowserRouter([{ element: <Root />, children: [
  { path: '/', element: page(() => import('./pages/Landing.tsx')) },
  { element: <Shell />, children: [
    ...(['calculator', 'assistant', 'graph', 'workbench', 'finance', 'statistics', 'camera', 'challenges', 'history', 'settings', 'about', 'demo'] as const).map((p) => ({ path: `/${p}`, element: page(pages[p]) })),
    { path: '/learn/:id?', element: page(pages.learn) },
    { path: '*', element: <NotFound /> },
  ] },
] }])

function App() {
  useEffect(() => {
    if (!import.meta.env.PROD) return
    void import('virtual:pwa-register').then(({ registerSW }) => {
      const update = registerSW({ onNeedRefresh: () => toast('A new version is ready.', { label: 'Update', run: () => void update(true) }), onOfflineReady: () => toast('Ready to work offline') })
    })
  }, [])
  return <RouterProvider router={router} />
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
