/// <reference types="vite/client" />
import '@fontsource-variable/manrope'
import '@fontsource-variable/heebo'
import { createRoot } from 'react-dom/client'
import { useState, useEffect } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, useLocation } from 'react-router-dom'
import { Box, Button } from '@mui/material'
import { initialize, queryClient, useAuth, useT } from './api'
import { Appearance, Loading, Notice } from './ui'
import { SignInLayout, Workspace } from './Shell'

function App() {
  const t = useT()
  const user = useAuth(state => state.user)
  const { pathname } = useLocation()
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  useEffect(() => {
    if (status !== 'loading') return
    initialize().then(() => setStatus('ready'), () => setStatus('failed'))
  }, [status])
  if (status !== 'ready') return <Box maxWidth={640} mx="auto" p={4}>
    {status === 'loading' ? <Loading /> : <>
      <Notice error={t('Cannot connect to SaveVault.', 'לא ניתן להתחבר ל־SaveVault.')} />
      <Button onClick={() => setStatus('loading')}>{t('Try again', 'ניסיון נוסף')}</Button>
    </>}
  </Box>
  if (!user || ['/verify', '/reset'].includes(pathname)) return <SignInLayout />
  return <Workspace key={user.id} user={user} />
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <Appearance><BrowserRouter><App /></BrowserRouter></Appearance>
  </QueryClientProvider>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {
    // The online app also works when the browser blocks service workers.
  })
}
