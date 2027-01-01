import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import {
  Avatar, Badge, Box, Button, Chip, Divider, Drawer, IconButton, Stack, Tooltip, Typography,
  useMediaQuery, useTheme,
} from '@mui/material'
import {
  ArrowLeftRight, Bell, CalendarClock, ChartColumn, PieChart, ShieldCheck, FileText, Trophy, Globe2, LayoutDashboard, LogOut, Menu,
  Moon, Settings2, Sparkles, Sun, Target, WalletCards, X,
} from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { api, useAuth, useData, usePrefs, useT, type User } from './api'
import { Auth, Notifications, Settings } from './Identity'
import { Loading, Notice } from './ui'

const Analytics = lazy(() => import('./Reporting').then(m => ({ default: m.Analytics })))
const Reports = lazy(() => import('./Reporting').then(m => ({ default: m.Reports })))
const Challenges = lazy(() => import('./Challenges').then(m => ({ default: m.Challenges })))
const Assistant = lazy(() => import('./Assistant').then(m => ({ default: m.Assistant })))
const Admin = lazy(() => import('./Admin').then(m => ({ default: m.Admin })))
const Goals = lazy(() => import('./Goals').then(m => ({ default: m.Goals })))
const Dashboard = lazy(() => import('./Dashboard').then(m => ({ default: m.Dashboard })))
const Transactions = lazy(() => import('./Transactions').then(m => ({ default: m.Transactions })))
const Wallets = lazy(() => import('./Wallets').then(m => ({ default: m.Wallets })))
const Budgets = lazy(() => import('./Planning').then(m => ({ default: m.Budgets })))
const Rules = lazy(() => import('./Planning').then(m => ({ default: m.Rules })))

function Brand() {
  return <Stack direction="row" alignItems="center" gap={1} dir="ltr">
    <img src="/mark.svg" alt="" width={38} height={38} />
    <Typography fontWeight={800} fontSize="1.38rem" letterSpacing="-0.04em">SaveVault</Typography>
  </Stack>
}

function DisplayOptions() {
  const t = useT()
  const dark = useTheme().palette.mode === 'dark'
  const { user, setUser } = useAuth()
  const { language, setLanguage, setTheme } = usePrefs()
  const update = useMutation({
    mutationFn: async (changes: Partial<Pick<User, 'language' | 'theme'>>) => {
      if (user) {
        const profile = await api<User>('auth/me/', changes, 'PATCH')
        if (useAuth.getState().user?.id === user.id) setUser(profile)
      } else {
        if (changes.language) setLanguage(changes.language)
        if (changes.theme) setTheme(changes.theme)
      }
    },
  })
  const mode = dark ? t('Light mode', 'מצב בהיר') : t('Dark mode', 'מצב כהה')
  return <>
    <Notice error={update.error} />
    <Button color="inherit" startIcon={<Globe2 size={18}/>} disabled={update.isPending}
      onClick={() => update.mutate({ language: language === 'he' ? 'en' : 'he' })}>
      {language === 'he' ? 'English' : 'עברית'}
    </Button>
    <Tooltip title={mode}>
      <IconButton color="inherit" aria-label={mode} disabled={update.isPending}
        onClick={() => update.mutate({ theme: dark ? 'light' : 'dark' })}>
        {dark ? <Sun size={20}/> : <Moon size={20}/>}
      </IconButton>
    </Tooltip>
  </>
}

export function SignInLayout() {
  const t = useT()
  return <Box component="main" sx={{ minHeight: '100dvh', display: 'grid',
    gridTemplateColumns: { xs: '1fr', md: 'minmax(380px, 0.9fr) 1.1fr' } }}>
    <Stack sx={{ display: { xs: 'none', md: 'flex' }, color: '#fff', p: 'clamp(36px, 5vw, 92px)',
      background: 'radial-gradient(ellipse at 54% 45%, #156d62, transparent 54%), linear-gradient(150deg, #0c1e31, #103645)' }}>
      <Brand />
      <Stack flex={1} justifyContent="center" gap={2} maxWidth={500} mx="auto">
        <Box component="img" src="/piggy.svg" alt="" sx={{ width: '80%', alignSelf: 'center', maxHeight: '39vh' }}/>
        <Typography fontWeight={800} fontSize="clamp(2.15rem, 3.3vw, 3.6rem)" lineHeight={1.1} letterSpacing="-0.045em">
          {t('See your savings grow.', 'לראות את החיסכון גדל.')}
        </Typography>
        <Typography fontSize="1.05rem" color="#c5e1dd">
          {t('Track everyday spending, set a monthly budget and follow each goal from the first deposit.',
            'עקבו אחר ההוצאות היומיות, הגדירו תקציב חודשי וראו את ההתקדמות בכל יעד מההפקדה הראשונה.')}
        </Typography>
      </Stack>
    </Stack>
    <Stack bgcolor="background.paper" px={{ xs: 2.5, sm: 5 }} py={3}>
      <Stack direction="row" alignItems="center" flexWrap="wrap">
        <Box display={{ md: 'none' }}><Brand /></Box>
        <Box flex={1}/><DisplayOptions />
      </Stack>
      <Box width="100%" maxWidth={414} m="auto" py={5}><Auth /></Box>
    </Stack>
  </Box>
}

const sidebarWidth = 234

export function Workspace({ user }: { user: User }) {
  const t = useT()
  const { pathname } = useLocation()
  const desktop = useMediaQuery(useTheme().breakpoints.up('md'))
  const [open, setOpen] = useState(false)
  const logout = useMutation({ mutationFn: useAuth(state => state.logout) })
  const notifications = useData<{ read: boolean }[]>('notifications/')
  const pages = [
    { path: '/', title: t('Dashboard', 'לוח בקרה'), icon: LayoutDashboard, page: Dashboard },
    { path: '/wallets', title: t('Wallets', 'ארנקים'), icon: WalletCards, page: Wallets },
    { path: '/transactions', title: t('Transactions', 'תנועות'), icon: ArrowLeftRight, page: Transactions },
    { path: '/goals', title: t('Savings goals', 'יעדי חיסכון'), icon: Target, page: Goals },
    { path: '/budgets', title: t('Budgets', 'תקציבים'), icon: PieChart, page: Budgets },
    { path: '/rules', title: t('Recurring rules', 'כללים קבועים'), icon: CalendarClock, page: Rules },
    { path: '/challenges', title: t('Challenges', 'אתגרים'), icon: Trophy, page: Challenges },
    { path: '/analytics', title: t('Analytics', 'ניתוח נתונים'), icon: ChartColumn, page: Analytics },
    { path: '/reports', title: t('Reports', 'דוחות'), icon: FileText, page: Reports },
    { path: '/assistant', title: t('Savings assistant', 'עוזר החיסכון'), icon: Sparkles, page: Assistant },
    ...(user.is_staff ? [{ path: '/admin', title: t('Administration', 'ניהול'), icon: ShieldCheck, page: Admin }] : []),
    { path: '/settings', title: t('Settings', 'הגדרות'), icon: Settings2, page: Settings },
  ]
  const inbox = t('Notifications', 'התראות')
  const title = pages.find(item => item.path === pathname)?.title ?? inbox
  useEffect(() => {
    document.title = title + ' · SaveVault'
    window.scrollTo(0, 0)
  }, [pathname, title])
  const signOut = t('Sign out', 'יציאה')
  return <Box display="flex" minHeight="100dvh">
    <Drawer variant={desktop ? 'permanent' : 'temporary'} open={desktop || open} onClose={() => setOpen(false)}
      sx={{ width: desktop ? sidebarWidth : 0, flexShrink: 0, '& .MuiDrawer-paper': {
        width: sidebarWidth, backgroundColor: '#0c2031', color: '#c2d1df', border: 0,
      } }}>
      <Stack p={2.25} height="100%" gap={1.5}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" color="white" px={0.75} py={0.6}>
          <Brand />
          {!desktop && <IconButton color="inherit" aria-label={t('Close menu', 'סגירת תפריט')} onClick={() => setOpen(false)}><X size={19}/></IconButton>}
        </Stack>
        <Stack component="nav" aria-label={t('Main menu', 'תפריט ראשי')} gap={0.55} flex={1}>
          {pages.map(({ path, title, icon: Icon }) => <Box key={path}>
            {(path === '/goals' || path === '/analytics' || path === '/settings') && <Divider sx={{ borderColor: '#ffffff20', my: 1.15 }} />}
            <Button component={NavLink} end to={path} startIcon={<Icon size={19} />} fullWidth
              onClick={() => setOpen(false)} sx={{
                color: 'inherit', px: 2.1, py: 1, justifyContent: 'flex-start', gap: 0.6,
                '&:hover': { bgcolor: '#ffffff0c' },
                '&.active': { color: '#6eebbf', bgcolor: '#16443f' },
              }}>{title}</Button>
          </Box>)}
        </Stack>
        <Button onClick={() => logout.mutate()} disabled={logout.isPending}
          startIcon={<LogOut size={18} />} color="inherit" sx={{ justifyContent: 'flex-start', px: 2.1 }}>{signOut}</Button>
      </Stack>
    </Drawer>
    <Box flex={1} minWidth={0}>
      <Stack component="header" direction="row" alignItems="center" gap={{ xs: 0, sm: 1 }} px={{ xs: 1.5, sm: 3.5 }}
        py={1.45} bgcolor="background.paper" borderBottom={1} borderColor="divider">
        {!desktop && <IconButton aria-label={t('Open menu', 'פתיחת תפריט')} color="inherit" onClick={() => setOpen(true)}><Menu /></IconButton>}
        {user.is_demo && <Chip label={t('Demo', 'הדגמה')} color="success" variant="outlined" size="small" />}
        <Box flex={1}/>
        <DisplayOptions />
        <Tooltip title={inbox}>
          <IconButton component={Link} to="/notifications" aria-label={inbox} color="inherit">
            <Badge variant="dot" color="error" invisible={!notifications.data?.some(item => !item.read)}><Bell size={20}/></Badge>
          </IconButton>
        </Tooltip>
        <Divider orientation="vertical" flexItem sx={{ mx: { xs: 0.75, sm: 1.75 }, my: 0.5 }}/>
        <Stack component={Link} to="/settings" aria-label={t('My profile', 'הפרופיל שלי')} direction="row" alignItems="center"
          gap={1} sx={{ textDecoration: 'none', maxWidth: 180 }}>
          <Avatar sx={{ bgcolor: '#d5f6ea', color: '#12634c', height: 36, width: 36, fontSize: 16, fontWeight: 800 }}>
            {(user.first_name || user.email).slice(0, 1).toUpperCase()}
          </Avatar>
          <Typography display={{ xs: 'none', sm: 'block' }} variant="subtitle2" noWrap>{user.first_name || user.email}</Typography>
        </Stack>
      </Stack>
      <Box component="main" maxWidth={1550} mx="auto" p={{ xs: 1.8, sm: 3, lg: 4 }}>
        <Suspense fallback={<Loading />}>
          <Routes>
            {pages.map(({ path, page: Page }) => <Route key={path} path={path} element={<Page />} />)}
            <Route path="/notifications" element={<Notifications />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Box>
    </Box>
  </Box>
}
