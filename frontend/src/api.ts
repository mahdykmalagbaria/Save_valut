import { useCallback } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { QueryClient, useQuery } from '@tanstack/react-query'
import i18n from 'i18next'
import { initReactI18next, useTranslation } from 'react-i18next'

export type Language = 'en' | 'he'
export type ThemeMode = 'system' | 'light' | 'dark'

export interface User {
  id: number
  email: string
  first_name: string
  is_staff: boolean
  is_superuser: boolean
  is_demo: boolean
  email_verified: boolean
  currency: string
  monthly_income: string
  language: Language
  theme: ThemeMode
  totp_enabled: boolean
  in_app_notifications: boolean
  email_notifications: boolean
}
export interface LoginResult { access: string; user: User; session_id: string }

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 20_000, retry: false, refetchOnWindowFocus: true } },
})

interface Preferences {
  language: Language
  theme: ThemeMode
  setLanguage: (language: Language) => void
  setTheme: (theme: ThemeMode) => void
}

export const usePrefs = create<Preferences>()(persist(
  set => ({
    language: 'en',
    theme: 'system',
    setLanguage: language => set({ language }),
    setTheme: theme => set({ theme }),
  }),
  { name: 'savevault-preferences' },
))

void i18n.use(initReactI18next).init({
  lng: usePrefs.getState().language,
  supportedLngs: ['en', 'he'],
  fallbackLng: 'en',
  keySeparator: false,
  nsSeparator: false,
  resources: { en: { translation: {} }, he: { translation: {} } },
  interpolation: { escapeValue: false },
})

usePrefs.subscribe((current, previous) => {
  if (current.language !== previous.language) void i18n.changeLanguage(current.language)
})

/** Keep short, localized strings beside the controls that use them. */
export function useT() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  return useCallback((english: string, hebrew: string) => t(english, {
    defaultValue: lang === 'he' ? hebrew : english,
  }), [t, lang])
}

export const currencies = ['ILS', 'USD', 'EUR', 'GBP']
export const symbols: Record<string, string> = { ILS: '₪', USD: '$', EUR: '€', GBP: '£' }

// Format the API decimal string directly, even when it exceeds JS numeric precision.
export function money(amount: string, currency: string) {
  const [whole, fractional = ''] = String(amount).split('.')
  const grouped = whole.replace(/^-/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const sign = whole.startsWith('-') ? '−' : ''
  return sign + (symbols[currency] ?? currency + ' ') + grouped + '.' + fractional.padEnd(2, '0')
}

interface Auth {
  user: User | null
  login: (response: LoginResult) => void
  logout: () => Promise<void>
  setUser: (user: User | null) => void
}

let access = ''
let csrf = ''
let renewing: Promise<void> | undefined
// The HTTP-only refresh cookie is shared across tabs. Pin this tab to its own sign-in.
const sessionKey = 'savevault-session'
let sessionId = sessionStorage.getItem(sessionKey)

function requireSession(expected: string | null) {
  if (sessionId !== expected) throw new DOMException('Session changed', 'AbortError')
}

export const useAuth = create<Auth>((set, get) => ({
  user: null,
  setUser: user => {
    if (!user) {
      access = ''
      sessionId = null
      renewing = undefined
      sessionStorage.removeItem(sessionKey)
      queryClient.clear()
    } else {
      if (get().user?.id !== user.id) return
      usePrefs.setState({ language: user.language, theme: user.theme })
    }
    set({ user })
  },
  login: ({ access: token, session_id, user }) => {
    if (sessionId && sessionId !== session_id) {
      renewing = undefined
      queryClient.clear()
    }
    access = token
    sessionId = session_id
    sessionStorage.setItem(sessionKey, session_id)
    usePrefs.setState({ language: user.language, theme: user.theme })
    set({ user })
  },
  logout: async () => {
    const expected = sessionId
    try {
      await api('auth/logout/', {})
    } finally {
      if (sessionId === expected) get().setUser(null)
    }
  },
}))

export class ApiError extends Error {
  constructor(public status: number, public data: any, message: string) {
    super(message)
  }
}

function details(data: unknown): string {
  if (Array.isArray(data)) return data.map(details).join(' ')
  if (typeof data === 'object' && data) {
    return Object.entries(data).map(([key, value]) => {
      const prefix = ['detail', 'error', 'non_field_errors'].includes(key) ? '' : key + ': '
      return prefix + details(value)
    }).join(' ')
  }
  return String(data ?? '')
}

function refresh(expected: string) {
  if (!renewing) {
    renewing = api<LoginResult>('auth/refresh/', { session_id: expected })
      .then(result => {
        requireSession(expected)
        if (result.session_id !== expected) throw new ApiError(401, null, 'Session expired.')
        useAuth.getState().login(result)
      })
      .catch(error => {
        if (sessionId === expected && error instanceof ApiError && [400,401,403].includes(error.status)) {
          useAuth.getState().setUser(null)
        }
        throw error
      })
      .finally(() => { if (sessionId === expected) renewing = undefined })
  }
  return renewing
}

export async function initialize() {
  const config = await api<{ csrf: string }>('auth/config/')
  csrf = config.csrf
  if (sessionId) {
    try {
      await refresh(sessionId)
    } catch (error) {
      if (!(error instanceof ApiError) || ![400,401,403].includes(error.status)) throw error
    }
  }
}

async function request(path: string, body?: unknown, method?: string, key?: string): Promise<Response> {
  const verb = method || (body === undefined ? 'GET' : 'POST')
  const headers: Record<string, string> = {}
  const form = body instanceof FormData
  const payload = form ? body : JSON.stringify(body)
  if (!form && payload) headers['Content-Type'] = 'application/json'
  if (verb !== 'GET') {
    if (csrf) headers['X-CSRFToken'] = csrf
    headers['Idempotency-Key'] = key ?? crypto.randomUUID()
  }
  const perform = () => {
    if (access) headers.Authorization = 'Bearer ' + access
    return fetch('/api/' + path.replace(/^\//, ''), {
      method: verb, body: payload, headers, cache: 'no-store', credentials: 'same-origin',
    })
  }
  const original = access
  const expected = sessionId
  let response = await perform()
  if (response.status === 401 && original && expected && !path.includes('auth/refresh/')) {
    requireSession(expected)
    if (original === access) await refresh(expected)
    requireSession(expected)
    if (access) response = await perform()
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new ApiError(response.status, data, details(data) || response.statusText || 'Request failed')
  }
  return response
}

export async function api<T = any>(path: string, body?: unknown, method?: string, key?: string): Promise<T> {
  const expected = sessionId
  const response = await request(path, body, method, key)
  const text = await response.text()
  requireSession(expected)
  return text ? JSON.parse(text) : undefined as T
}

export async function download(path: string, filename: string) {
  const expected = sessionId
  const response = await request(path)
  const blob = await response.blob()
  requireSession(expected)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function useData<T = any>(path: string) {
  const user = useAuth(state => state.user)
  return useQuery<T>({
    queryKey: [user?.id, path],
    queryFn: () => api<T>(path),
    enabled: !!path && !!user,
  })
}

export function useSave() {
  return useCallback(async <T = any>(path: string, body?: unknown, method?: string, key?: string): Promise<T> => {
    const expected = sessionId
    const data = await api<T>(path, body, method, key)
    await queryClient.invalidateQueries()
    requireSession(expected)
    return data
  }, [])
}
