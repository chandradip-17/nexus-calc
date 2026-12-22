import { Bot, Calculator, Camera, ChartColumn, ChartSpline, GraduationCap, History, House, Info, MonitorPlay, Settings, Sigma, Trophy, Wallet } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface NavItem { to: string; name: string; short?: string; icon: LucideIcon; about: string; key?: string; load?: () => Promise<unknown> }
const pages = {
  calculator: () => import('../pages/Calculator.tsx'), assistant: () => import('../pages/Assistant.tsx'), graph: () => import('../pages/Graph.tsx'), workbench: () => import('../pages/Workbench.tsx'),
  finance: () => import('../pages/Finance.tsx'), statistics: () => import('../pages/Statistics.tsx'), camera: () => import('../pages/Camera.tsx'), learn: () => import('../pages/Learn.tsx'),
  challenges: () => import('../pages/Challenges.tsx'), history: () => import('../pages/History.tsx'), settings: () => import('../pages/Settings.tsx'), about: () => import('../pages/About.tsx'), demo: () => import('../pages/Demo.tsx'),
}
export { pages }
export const NAV: { items: NavItem[] }[] = [
  { items: [
    { to: '/', name: 'Home', icon: House, about: 'What NEXUS CALC is and how it checks itself' },
    { to: '/calculator', name: 'Calculator', icon: Calculator, about: 'Standard, scientific, programmer and unit modes', key: '1', load: pages.calculator },
    { to: '/assistant', name: 'AI Assistant', short: 'Assistant', icon: Bot, about: 'Ask in plain English', key: '2', load: pages.assistant },
    { to: '/graph', name: 'Graph Studio', short: 'Graph', icon: ChartSpline, about: 'Plot functions, find roots and crossings', key: '3', load: pages.graph },
    { to: '/workbench', name: 'Workbench', icon: Sigma, about: 'Equations, calculus and matrices, with steps', key: '4', load: pages.workbench },
    { to: '/finance', name: 'Financial Tools', short: 'Finance', icon: Wallet, about: 'Interest, EMI, mortgage, SIP, tax and more', key: '5', load: pages.finance },
    { to: '/statistics', name: 'Statistics', icon: ChartColumn, about: 'Summaries, regression and probability', key: '6', load: pages.statistics },
    { to: '/camera', name: 'Camera Solver', icon: Camera, about: 'Solve a photo of a problem', key: '7', load: pages.camera },
  ] },
  { items: [
    { to: '/learn', name: 'Learn', icon: GraduationCap, about: 'Formulas explained and solvable for any letter', key: '8', load: pages.learn },
    { to: '/challenges', name: 'Challenges', icon: Trophy, about: 'Timed practice with worked answers', key: '9', load: pages.challenges },
    { to: '/history', name: 'History', icon: History, about: 'Everything you have worked out', key: '0', load: pages.history },
  ] },
  { items: [
    { to: '/demo', name: 'Guided demo', icon: MonitorPlay, about: 'Six live scenes, two minutes', load: pages.demo },
    { to: '/settings', name: 'Settings', icon: Settings, about: 'Theme, angles, currency, precision and data', load: pages.settings },
    { to: '/about', name: 'About', icon: Info, about: 'Version, methods, limits and privacy', load: pages.about },
  ] },
]
export const ALL = NAV.flatMap((g) => g.items)

const mac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)
/** The key that opens the command bar, as printed on this keyboard. */
export const MOD = mac ? '⌘' : 'Ctrl'
