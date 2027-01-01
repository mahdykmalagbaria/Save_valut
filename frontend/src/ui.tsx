import { type ReactNode, useEffect, useMemo } from 'react'
import { CacheProvider } from '@emotion/react'
import createCache from '@emotion/cache'
import { prefixer } from 'stylis'
import rtlPlugin from '@mui/stylis-plugin-rtl'
import {
  Alert, Box, Button, CssBaseline, LinearProgress, Paper, Skeleton, Stack, Typography,
  createTheme, ThemeProvider, useMediaQuery, type PaperProps,
} from '@mui/material'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs'
import { heIL } from '@mui/material/locale'
import { heIL as pickerHe } from '@mui/x-date-pickers/locales'
import 'dayjs/locale/he'
import { Link } from 'react-router-dom'
import { ArrowRight, Inbox } from 'lucide-react'
import { usePrefs, useT } from './api'

const ltrCache = createCache({ key: 'mui' })
const rtlCache = createCache({ key: 'muirtl', stylisPlugins: [prefixer, rtlPlugin] })

export function Appearance({ children }: { children: ReactNode }) {
  const { language, theme: preference } = usePrefs()
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)')
  const dark = preference === 'system' ? prefersDark : preference === 'dark'
  const rtl = language === 'he'

  useEffect(() => {
    document.documentElement.lang = language
    document.documentElement.dir = rtl ? 'rtl' : 'ltr'
    document.documentElement.dataset.mode = dark ? 'dark' : 'light'
  }, [language, dark, rtl])

  const theme = useMemo(() => createTheme({
    direction: rtl ? 'rtl' : 'ltr',
    palette: {
      mode: dark ? 'dark' : 'light',
      primary: { main: dark ? '#49dfb0' : '#007956', contrastText: dark ? '#072520' : '#fff' },
      secondary: { main: dark ? '#9eaefa' : '#5167df' },
      error: { main: dark ? '#ff958a' : '#cc4646' },
      success: { main: dark ? '#49dfb0' : '#007956' },
      background: {
        default: dark ? '#0b1721' : '#f5f7fa',
        paper: dark ? '#142330' : '#ffffff',
      },
      text: {
        primary: dark ? '#eff6fa' : '#112439',
        secondary: dark ? '#aab8c8' : '#617187',
      },
      divider: dark ? '#273b4b' : '#e5eaf0',
    },
    shape: { borderRadius: 10 },
    typography: {
      fontFamily: '"Manrope Variable", "Heebo Variable", system-ui, sans-serif',
      fontSize: 14,
      h1: { fontSize: 'clamp(1.6rem, 2.3vw, 2rem)', fontWeight: 800, letterSpacing: '-0.04em' },
      h2: { fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.03em' },
      h3: { fontSize: '1.1rem', fontWeight: 800, letterSpacing: '-0.02em' },
      h4: { fontSize: '1.6rem', fontWeight: 800, letterSpacing: '-0.03em' },
      h5: { fontSize: '1.2rem', fontWeight: 800, letterSpacing: '-0.02em' },
      h6: { fontSize: '1.05rem', fontWeight: 800, lineHeight: 1.4, letterSpacing: '-0.02em' },
      subtitle1: { fontSize: '0.96rem', fontWeight: 700 },
      subtitle2: { fontWeight: 750 },
      body1: { fontSize: '0.94rem', fontWeight: 500 },
      body2: { fontSize: '0.875rem', fontWeight: 500 },
      caption: { fontSize: '0.77rem', fontWeight: 550 },
      button: { fontWeight: 750, textTransform: 'none', letterSpacing: '-0.01em' },
    },
    components: {
      MuiCssBaseline: { styleOverrides: {
        body: { margin: 0, minWidth: 320, fontVariantNumeric: 'tabular-nums' },
        'button, input': { fontFamily: 'inherit' },
        'a': { color: 'inherit' },
        'svg': { flexShrink: 0 },
        '[dir="rtl"] .directional': { transform: 'scaleX(-1)' },
        'input[type="date"]': { minWidth: 0 },
        '.MuiStack-root, .MuiGrid-root': { minWidth: 0 },
        ':focus-visible': { outline: '3px solid #5087e8', outlineOffset: 2 },
        '.MuiInputBase-input:focus-visible': { outline: 'none' },
        '.recharts-surface:focus-visible': { outlineOffset: -4 },
        '.recharts-default-tooltip': { color: '#142330' },
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': {
            transitionDuration: '0.01ms !important',
            animationDuration: '0.01ms !important',
            animationIterationCount: '1 !important',
          },
        },
        '@media print': {
          '.no-print, button, nav, aside, header': { display: 'none !important' },
          'main': { margin: '0 !important', padding: '0 !important' },
          '.MuiPaper-root': { boxShadow: 'none', breakInside: 'avoid' },
        },
      } },
      MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { minHeight: 40, gap: 2 },
          contained: { paddingInline: 17 },
          sizeSmall: { minHeight: 34, fontSize: 13 },
        },
      },
      MuiTextField: { defaultProps: { size: 'small' } },
      MuiFormControl: { defaultProps: { size: 'small' } },
      MuiDialog: { styleOverrides: { paper: { borderRadius: 18, margin: 16 } } },
      MuiDialogTitle: { styleOverrides: { root: { fontSize: '1.25rem', fontWeight: 800 } } },
      MuiDialogContent: { styleOverrides: { root: { '&.MuiDialogContent-root': { paddingTop: 10 } } } },
      MuiDialogActions: { styleOverrides: { root: { padding: '8px 24px 22px' } } },
      MuiChip: { styleOverrides: { root: { fontWeight: 700 } } },
      MuiLinearProgress: { styleOverrides: { root: { height: 7, borderRadius: 6 }, bar: { borderRadius: 6 } } },
      MuiTooltip: { defaultProps: { arrow: true, enterDelay: 450 } },
    },
  }, rtl ? heIL : {}, rtl ? pickerHe : {}), [rtl, dark])

  return <CacheProvider value={rtl ? rtlCache : ltrCache}>
    <ThemeProvider theme={theme}>
      <CssBaseline enableColorScheme />
      <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale={language}>
        {children}
      </LocalizationProvider>
    </ThemeProvider>
  </CacheProvider>
}

export function Panel({ sx, children, ...props }: PaperProps) {
  return <Paper variant="outlined" sx={[{
    p: { xs: 2.15, sm: 2.75 }, minWidth: 0, borderRadius: '18px',
    borderColor: 'divider', boxShadow: '0 2px 4px rgba(12, 35, 53, .022)',
  }, ...(Array.isArray(sx) ? sx : [sx])]} {...props}>{children}</Paper>
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <Stack direction={{ xs: 'column', sm: 'row' }} gap={2} justifyContent="space-between" alignItems={{ xs: 'start', sm: 'center' }} mb={3}>
    <Box>
      <Typography variant="h1" mb={subtitle ? 0.65 : 0}>{title}</Typography>
      {subtitle && <Typography color="text.secondary" variant="body2">{subtitle}</Typography>}
    </Box>
    {action}
  </Stack>
}

export function Notice({ error }: { error?: unknown }) {
  const t = useT()
  if (!error) return null
  return <Alert severity="error" sx={{ my: 1, overflowWrap: 'anywhere' }}>
    {error instanceof Error ? error.message :
      typeof error === 'string' ? error : t('Could not load data. Please try again.', 'לא ניתן לטעון נתונים. נסו שוב.')}
  </Alert>
}

export function Loading() {
  return <Stack spacing={2} aria-busy>
    {[132, 240, 220].map(height => <Skeleton key={height} variant="rounded" height={height} sx={{ borderRadius: '18px' }} />)}
  </Stack>
}

export function Empty({ children }: { children: ReactNode }) {
  return <Stack alignItems="center" justifyContent="center" gap={1} py={4} color="text.secondary" textAlign="center">
    <Inbox size={32} strokeWidth={1.5} aria-hidden />
    <Typography variant="body2">{children}</Typography>
  </Stack>
}

export function ViewAll({ to }: { to: string }) {
  const t = useT()
  return <Button size="small" component={Link} to={to} sx={{ whiteSpace: 'nowrap', minWidth: 'auto', px: 0 }} endIcon={<ArrowRight size={15} className="directional" />}>
    {t('View all', 'הצג הכל')}
  </Button>
}

export function Progress({ value, color, label }: { value: string; color?: string; label: string }) {
  return <LinearProgress variant="determinate" aria-label={label} value={Math.min(100, Math.max(0, Number(value)))}
    sx={{ bgcolor: 'divider', '& .MuiLinearProgress-bar': { bgcolor: color || 'primary.main', animation: 'fill 660ms ease-out' },
      '@keyframes fill': { from: { transform: 'translateX(-100%)' } } }} />
}
