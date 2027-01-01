import { type FormEvent, useEffect, useRef, useState } from 'react'
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider,
  FormControlLabel, IconButton, InputAdornment, Link, MenuItem, Stack, Switch, TextField, Typography,
} from '@mui/material'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  ArrowRight, Bell, Check, CheckCheck, Download, Eye, EyeOff, Fingerprint, KeyRound, Laptop,
  LockKeyhole, Mail, PiggyBank, ShieldCheck, UserRound,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  api, ApiError, currencies, download, type LoginResult, type User, useAuth, useData, usePrefs,
  useSave, useT,
} from './api'
import { Empty, Loading, Notice, PageTitle, Panel } from './ui'

type AuthPage = 'login' | 'register' | 'forgot' | 'verify' | 'reset'
type AuthConfig = { demo: boolean; registration_open: boolean; google_client_id: string }

type GoogleIdentity = {
  initialize: (options: {client_id: string; callback: (value: {credential: string}) => void}) => void
  renderButton: (node: HTMLDivElement, options: {theme: string; size: string; width: number}) => void
}
declare global {
  interface Window {
    google?: {accounts: {id: GoogleIdentity}}
  }
}

function GoogleButton({ client, onLogin }: {client: string; onLogin: (credential: string) => void}) {
  const element = useRef<HTMLDivElement>(null)
  const [enabled, setEnabled] = useState(false)
  const [failed, setFailed] = useState(false)
  const t = useT()
  useEffect(() => {
    if (!enabled) return
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.referrerPolicy = 'no-referrer'
    script.onload = () => {
      if (!element.current) return
      if (!window.google) return setFailed(true)
      const identity = window.google.accounts.id
      identity.initialize({client_id: client, callback: data => {
        if (element.current) onLogin(data.credential)
      }})
      identity.renderButton(element.current, {
        theme: 'outline', size: 'large', width: Math.min(element.current.clientWidth, 400),
      })
    }
    script.onerror = () => setFailed(true)
    document.head.append(script)
    return () => { script.remove() }
  }, [client, enabled, onLogin])
  if (!enabled) return <Button type="button" variant="outlined" size="large" onClick={() => setEnabled(true)}>
    {t('Continue with Google', 'המשך עם Google')}
  </Button>
  return failed ?
    <Alert severity="warning">{t('Google sign-in is unavailable.', 'הכניסה דרך Google אינה זמינה.')}</Alert> :
    <div ref={element} />
}

function OtpInput() {
  const t = useT()
  return <TextField name="otp" label={t('Authenticator code', 'קוד אימות')} autoFocus required
    autoComplete="one-time-code" size="medium"
    slotProps={{htmlInput: {inputMode: 'numeric', pattern: '[0-9]{6}', maxLength: 6, dir: 'ltr'}}}
  />
}

export function Auth() {
  const t = useT()
  const { pathname, hash } = useLocation()
  const { user, setUser, login } = useAuth()
  const navigate = useNavigate()
  const { language, theme } = usePrefs()
  const [page, setPage] = useState<AuthPage>(() => {
    const path = pathname.slice(1)
    return path === 'verify' || path === 'reset' || path === 'register' || path === 'forgot' ? path : 'login'
  })
  const [showPassword, setShowPassword] = useState(false)
  const [otp, setOtp] = useState(false)
  const [credential, setCredential] = useState('')
  const [message, setMessage] = useState('')
  const config = useQuery({queryKey: ['auth-config'], queryFn: () => api<AuthConfig>('auth/config/')})
  const signIn = page === 'login'
  const signingUp = page === 'register'
  const content = {
    login: [t('Welcome back', 'ברוכים השבים'), t('Sign in to your SaveVault account.', 'היכנסו לחשבון SaveVault שלכם.'), t('Sign in', 'כניסה')],
    register: [t('Create your account', 'יצירת חשבון'), t('Set a goal and track your first contribution.', 'הגדירו יעד ועקבו אחר ההפקדה הראשונה.'), t('Create account', 'יצירת חשבון')],
    forgot: [t('Forgot your password?', 'שכחתם את הסיסמה?'), t('Enter your email to request a reset link.', 'הזינו כתובת דוא״ל לקבלת קישור לאיפוס.'), t('Send reset link', 'שליחת קישור לאיפוס')],
    reset: [t('Set a new password', 'הגדרת סיסמה חדשה'), t('Use at least eight characters.', 'השתמשו בשמונה תווים לפחות.'), t('Update password', 'עדכון סיסמה')],
    verify: [t('Verify your email', 'אימות כתובת הדוא״ל'), t('Confirm your address to receive email updates.', 'אשרו את הכתובת כדי לקבל עדכונים בדוא״ל.'), t('Verify email', 'אימות הדוא״ל')],
  }[page]

  const operation = useMutation({
    mutationFn: async (data: Record<string, FormDataEntryValue>) => {
      setMessage('')
      const link = Object.fromEntries(new URLSearchParams(hash.slice(1)))
      if (page === 'verify' || page === 'reset' || page === 'forgot') {
        await api('auth/' + page + '/', {...link, ...data})
        if (page === 'verify' && user) {
          setUser(await api<User>('auth/me/'))
          navigate('/settings', {replace: true})
        } else {
          if (page === 'reset') setUser(null)
          setPage('login')
          setMessage(page === 'forgot' ? t('If this account exists, a reset link is on its way.', 'אם החשבון קיים, קישור לאיפוס נשלח.')
            : page === 'verify' ? t('Email verified.', 'הדוא״ל אומת.') : t('Password updated.', 'הסיסמה עודכנה.'))
          navigate('/', {replace: true})
        }
        return
      }
      const action = data.demo ? 'demo' : data.credential ? 'google' : page
      try {
        const result = await api<LoginResult>('auth/' + action + '/', {...data, language, theme})
        login(result)
        navigate('/', {replace: true})
      } catch (error) {
        if (error instanceof ApiError && error.data?.otp) {
          if (data.credential) setCredential(String(data.credential))
          if (!otp) {
            setOtp(true)
            return
          }
        }
        throw error
      }
    },
  })

  function change(next: AuthPage) {
    setPage(next)
    setOtp(false)
    setCredential('')
    setMessage('')
    setShowPassword(false)
    operation.reset()
    navigate(next === 'login' ? '/' : '/' + next, {replace: true})
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    operation.mutate(Object.fromEntries(new FormData(event.currentTarget)))
  }

  const {mutate} = operation
  const googleLogin = useRef((credential: string) => mutate({credential}))
  const alt = signingUp ? t('Already have an account?', 'כבר יש לכם חשבון?') : t('New to SaveVault?', 'חדשים ב־SaveVault?')
  return <Stack gap={3}>
    <Box>
      <Typography variant="h1" sx={{fontSize: 'clamp(1.95rem, 4vw, 2.25rem)'}}>{content[0]}</Typography>
      <Typography color="text.secondary" mt={1}>{content[1]}</Typography>
    </Box>
    <Stack component="form" key={page} onSubmit={submit} gap={2.25}>
      {message && <Alert severity="success">{message}</Alert>}
      <Notice error={config.error || operation.error} />
      {signingUp && <TextField label={t('First name', 'שם פרטי')} name="first_name"
        autoComplete="given-name" required size="medium" slotProps={{htmlInput: {maxLength: 80}}} />}
      {!credential && page !== 'verify' && page !== 'reset' && <TextField
        label={t('Email address', 'כתובת דוא״ל')} name="email" type="email" size="medium" required autoComplete="email"
        slotProps={{input: {startAdornment: <InputAdornment position="start"><Mail size={18}/></InputAdornment>}, htmlInput: {dir: 'ltr'}}}
      />}
      {!credential && page !== 'forgot' && page !== 'verify' && <TextField
        label={page === 'reset' ? t('New password', 'סיסמה חדשה') : t('Password', 'סיסמה')}
        size="medium" name="password" required type={showPassword ? 'text' : 'password'}
        autoComplete={signIn ? 'current-password' : 'new-password'}
        slotProps={{input: {
          startAdornment: <InputAdornment position="start"><LockKeyhole size={18}/></InputAdornment>,
          endAdornment: <InputAdornment position="end">
            <IconButton edge="end" size="small" onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? t('Hide password', 'הסתרת סיסמה') : t('Show password', 'הצגת סיסמה')}>
              {showPassword ? <EyeOff size={19}/> : <Eye size={19}/>}
            </IconButton>
          </InputAdornment>,
        }, htmlInput: {dir: 'ltr', minLength: signIn ? 1 : 8, maxLength: 256}}}
      />}
      {credential && <input type="hidden" name="credential" value={credential} />}
      {otp && <OtpInput/>}
      {signIn && !otp && <Link component="button" type="button" variant="body2" fontWeight={700}
        sx={{alignSelf: 'flex-end', mt: -0.65}} underline="hover" onClick={() => change('forgot')}>
        {t('Forgot password?', 'שכחתם סיסמה?')}
      </Link>}
      <Button type="submit" variant="contained" size="large" loading={operation.isPending}
        sx={{minHeight: 50}} endIcon={<ArrowRight size={18} className="directional"/>}>
        {content[2]}
      </Button>
      {(signIn || signingUp) && !otp && config.data?.google_client_id &&
        <GoogleButton client={config.data.google_client_id} onLogin={googleLogin.current} />}
      {signIn && !otp && config.data?.demo && <>
        <Divider><Typography color="text.secondary" variant="body2">{t('or', 'או')}</Typography></Divider>
        <Button variant="outlined" size="large" disabled={operation.isPending} startIcon={<PiggyBank size={21}/>}
          sx={{minHeight: 50}} onClick={() => operation.mutate({demo: 'yes'})}>
          {t('Explore demo', 'לחשבון הדגמה')}
        </Button>
      </>}
    </Stack>
    {signIn && !otp && !config.data?.registration_open ? null :
      <Typography variant="body2" align="center" color="text.secondary">
        {(signIn && !otp || signingUp) && alt + ' '}
        <Link type="button" component="button" underline="hover" fontWeight={750} variant="body2"
          sx={{verticalAlign: 'baseline'}} onClick={() => change(signIn && !otp ? 'register' : 'login')}>
          {signIn && !otp ? t('Create account', 'יצירת חשבון') : t('Back to sign in', 'חזרה לכניסה')}
        </Link>
      </Typography>}
  </Stack>
}

type Session = {id: string; device: string; created_at: string; last_seen: string; current: boolean}

function Sessions() {
  const t = useT()
  const {language} = usePrefs()
  const {data, error, isLoading} = useData<Session[]>('auth/sessions/')
  const save = useSave()
  const logout = useAuth(state => state.logout)
  const end = useMutation({
    mutationFn: (session: Session) => session.current ? logout()
      : save('auth/sessions/' + session.id + '/', undefined, 'DELETE'),
  })
  return <Panel>
    <Stack direction="row" alignItems="center" gap={1} mb={1.5}>
      <Laptop size={20}/><Typography variant="h2">{t('Signed-in devices', 'מכשירים מחוברים')}</Typography>
    </Stack>
    <Notice error={end.error || error}/>
    {isLoading && <Loading/>}
    <Stack divider={<Divider/>}>
      {data?.map(session => <Stack key={session.id} direction={{xs: 'column', sm: 'row'}} py={1.75}
        gap={1.5} alignItems={{xs: 'flex-start', sm: 'center'}}>
        <Box flex={1} minWidth={0}>
          <Typography variant="subtitle2" dir="auto" sx={{overflowWrap: 'anywhere'}}>
            {session.device || t('Unknown device', 'מכשיר לא מזוהה')}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {session.current ? t('This device', 'המכשיר הנוכחי') : t('Last active', 'פעילות אחרונה')}
            {' · '}{new Date(session.last_seen).toLocaleString(language)}
          </Typography>
        </Box>
        <Button variant="outlined" size="small" disabled={end.isPending} onClick={() => end.mutate(session)}>
          {t('Sign out', 'יציאה')}
        </Button>
      </Stack>)}
    </Stack>
  </Panel>
}

type SecurityAction = 'delete' | 'setup' | 'disable'

function SecurityDialog({user, action, close}: {user: User; action: SecurityAction; close: () => void}) {
  const t = useT()
  const [secret, setSecret] = useState('')
  const setUser = useAuth(state => state.setUser)
  const save = useSave()
  const mutation = useMutation({
    mutationFn: async (body: FormData) => {
      const data = Object.fromEntries(body)
      if (action === 'delete') {
        await api('auth/delete/', data)
        setUser(null)
      } else if (action === 'setup' && !secret) {
        setSecret((await api<{secret: string}>('auth/totp/setup/', data)).secret)
      } else {
        await save(secret ? 'auth/totp/enable/' : 'auth/totp/disable/', data)
        setUser(await api<User>('auth/me/'))
        close()
      }
    },
  })
  const title = action === 'delete' ? t('Delete account', 'מחיקת החשבון') :
    action === 'setup' ? t('Set up authenticator', 'הגדרת אפליקציית אימות') : t('Disable two-factor authentication', 'ביטול אימות דו־שלבי')
  return <Dialog open fullWidth maxWidth="xs" onClose={() => !mutation.isPending && close()}>
    <Box component="form" onSubmit={event => {
      event.preventDefault()
      mutation.mutate(new FormData(event.currentTarget))
    }}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Stack gap={2.5}>
          <Notice error={mutation.error}/>
          {action === 'delete' && <Alert severity="warning">
            {t('Permanently erase your account and records. Download your data first if you need a copy.',
              'החשבון והרשומות יימחקו לצמיתות. הורידו את הנתונים מראש אם תרצו לשמור עותק.')}
          </Alert>}
          {secret ? <>
            <Typography variant="body2">{t('In your authenticator app, enter this setup key for SaveVault. Then enter the six-digit code.',
              'הזינו באפליקציית האימות את מפתח ההגדרה של SaveVault, ולאחר מכן את הקוד בן שש הספרות.')}</Typography>
            <Box component="code" dir="ltr" sx={{p: 1.5, bgcolor: 'action.hover', borderRadius: 1, overflowWrap: 'anywhere'}}>{secret}</Box>
          </> : <TextField type="password" required label={t('Current password', 'סיסמה נוכחית')} name="password"
            autoComplete="current-password" size="medium"/>}
          {(secret || user.totp_enabled) && <OtpInput/>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={mutation.isPending}>{t('Cancel', 'ביטול')}</Button>
        <Button type="submit" color={action === 'delete' ? 'error' : 'primary'} variant="contained" loading={mutation.isPending}>
          {secret ? t('Confirm code', 'אישור הקוד') : title}
        </Button>
      </DialogActions>
    </Box>
  </Dialog>
}

function AccountSecurity({user}: {user: User}) {
  const t = useT()
  const [dialog, setDialog] = useState<SecurityAction | null>(null)
  const reset = useMutation({mutationFn: () => api('auth/forgot/', {email: user.email})})
  const exportData = useMutation({mutationFn: () => download('auth/export/', 'savevault.json')})
  return <Panel>
    <Stack gap={2.25}>
      <Stack direction="row" gap={1} alignItems="center">
        <ShieldCheck size={20}/><Typography variant="h2">{t('Security & data', 'אבטחה ונתונים')}</Typography>
      </Stack>
      {user.is_demo && <Alert severity="info">{t('Security changes are disabled for demo accounts.', 'לא ניתן לשנות הגדרות אבטחה בחשבון ההדגמה.')}</Alert>}
      <Notice error={reset.error || exportData.error}/>
      <Typography variant="body2" color="text.secondary">
        {t('Use an authenticator app to add a six-digit code to sign-in. If you joined with Google, set a password by email first.',
          'באפליקציית אימות ניתן להוסיף קוד בן שש ספרות לכניסה. אם נרשמתם דרך Google, הגדירו תחילה סיסמה בדוא״ל.')}
      </Typography>
      <Button variant="outlined" startIcon={<Fingerprint size={17}/>} disabled={user.is_demo}
        onClick={() => setDialog(user.totp_enabled ? 'disable' : 'setup')}>
        {user.totp_enabled ? t('Disable two-factor authentication', 'ביטול אימות דו־שלבי') : t('Enable two-factor authentication', 'הפעלת אימות דו־שלבי')}
      </Button>
      <Button variant="outlined" startIcon={<KeyRound size={17}/>} disabled={user.is_demo}
        onClick={() => reset.mutate()} loading={reset.isPending}>
        {t('Email password reset link', 'שליחת קישור לאיפוס הסיסמה')}
      </Button>
      {reset.isSuccess && <Alert severity="success">{t('Check your email for a reset link.', 'בדקו את תיבת הדואר לקבלת קישור לאיפוס.')}</Alert>}
      <Divider/>
      <Typography variant="subtitle1">{t('Your data', 'הנתונים שלך')}</Typography>
      <Typography variant="body2" color="text.secondary">{t('Download your profile and activity as a JSON file. The file contains personal information.',
        'הורדת הפרופיל והפעילות כקובץ JSON. הקובץ מכיל מידע אישי.')}</Typography>
      <Button variant="outlined" startIcon={<Download size={17}/>} loading={exportData.isPending} onClick={() => exportData.mutate()}>
        {t('Export my data', 'ייצוא הנתונים שלי')}
      </Button>
      {!user.is_staff && <Button color="error" disabled={user.is_demo} onClick={() => setDialog('delete')}>
        {t('Delete account', 'מחיקת החשבון')}
      </Button>}
      {dialog && <SecurityDialog user={user} action={dialog} close={() => setDialog(null)}/>}
    </Stack>
  </Panel>
}

function Profile({user}: {user: User}) {
  const t = useT()
  const setUser = useAuth(state => state.setUser)
  const save = useSave()
  const resend = useMutation({mutationFn: () => api('auth/resend/', {})})
  const update = useMutation({mutationFn: async (form: FormData) => {
    const next = await save<User>('auth/me/', {
      ...Object.fromEntries(form),
      in_app_notifications: form.has('in_app_notifications'),
      email_notifications: form.has('email_notifications'),
    }, 'PATCH')
    setUser(next)
  }})
  return <Panel>
    <Stack component="form" gap={2.5} onSubmit={event => {
      event.preventDefault()
      update.mutate(new FormData(event.currentTarget))
    }}>
      <Stack direction="row" gap={1} alignItems="center">
        <UserRound size={20}/><Typography variant="h2">{t('Profile', 'פרופיל')}</Typography>
      </Stack>
      <Notice error={update.error || resend.error}/>
      <Box>
        <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
          <Typography variant="subtitle2" dir="ltr" sx={{overflowWrap: 'anywhere'}}>{user.email}</Typography>
          {user.email_verified ? <Chip color="success" size="small" variant="outlined" label={t('Verified', 'מאומת')}/> :
            <Button onClick={() => resend.mutate()} loading={resend.isPending} size="small">{t('Send verification email', 'שליחת דוא״ל לאימות')}</Button>}
        </Stack>
        {resend.isSuccess && <Alert severity="success">{t('Check your inbox.', 'בדקו את תיבת הדואר.')}</Alert>}
      </Box>
      <TextField label={t('First name', 'שם פרטי')} name="first_name" autoComplete="given-name"
        defaultValue={user.first_name} slotProps={{htmlInput: {maxLength: 80}}} />
      <Stack direction={{xs: 'column', sm: 'row'}} gap={2}>
        <TextField fullWidth select name="language" label={t('Language', 'שפה')} defaultValue={user.language}>
          <MenuItem value="en">English</MenuItem><MenuItem value="he">עברית</MenuItem>
        </TextField>
        <TextField fullWidth select name="theme" label={t('Theme', 'תצוגה')} defaultValue={user.theme}>
          <MenuItem value="system">{t('System', 'מערכת')}</MenuItem>
          <MenuItem value="light">{t('Light', 'בהיר')}</MenuItem>
          <MenuItem value="dark">{t('Dark', 'כהה')}</MenuItem>
        </TextField>
      </Stack>
      <Stack direction={{xs: 'column', sm: 'row'}} gap={2}>
        <TextField fullWidth select name="currency" label={t('Base currency', 'מטבע בסיס')} defaultValue={user.currency}>
          {currencies.map(code => <MenuItem key={code} value={code}>{code}</MenuItem>)}
        </TextField>
        <TextField fullWidth name="monthly_income" label={t('Monthly income', 'הכנסה חודשית')} defaultValue={user.monthly_income}
          required slotProps={{htmlInput: {inputMode: 'decimal', dir: 'ltr'}}}/>
      </Stack>
      <Divider/>
      <Box>
        <Typography variant="subtitle1" mb={1}>{t('Notifications', 'התראות')}</Typography>
        <FormControlLabel control={<Switch name="in_app_notifications" defaultChecked={user.in_app_notifications}/>}
          label={t('In app', 'באפליקציה')}/>
        <FormControlLabel control={<Switch name="email_notifications" defaultChecked={user.email_notifications}/>}
          label={t('Email', 'דוא״ל')}/>
        {!user.email_verified && <Typography variant="body2" color="text.secondary">
          {t('Verify your address to receive email notifications.', 'אשרו את כתובת הדוא״ל כדי לקבל התראות.')}
        </Typography>}
      </Box>
      {update.isSuccess && <Alert severity="success">{t('Preferences saved.', 'ההעדפות נשמרו.')}</Alert>}
      <Button type="submit" variant="contained" loading={update.isPending}>{t('Save changes', 'שמירת שינויים')}</Button>
    </Stack>
  </Panel>
}

export function Settings() {
  const t = useT()
  const user = useAuth(state => state.user)
  if (!user) return null
  return <>
    <PageTitle title={t('Settings', 'הגדרות')} subtitle={t('Manage your profile, preferences and sign-ins.', 'ניהול הפרופיל, ההעדפות והכניסות לחשבון.')}/>
    <Stack gap={2.5}>
      <Box display="grid" gridTemplateColumns={{xs: '1fr', lg: '1.15fr 1fr'}} gap={2.5}>
        <Profile user={user} key={user.theme + user.language}/>
        <AccountSecurity user={user}/>
      </Box>
      <Sessions/>
    </Stack>
  </>
}

type InboxItem = {id: number; kind: string; created_at: string; read: boolean; message: string}

export function Notifications() {
  const t = useT()
  const {language} = usePrefs()
  const {data, isLoading, error} = useData<InboxItem[]>('notifications/')
  const save = useSave()
  const read = useMutation({mutationFn: (id?: number) => save('notifications/', id ? {id} : {})})
  return <>
    <PageTitle title={t('Notifications', 'התראות')} action={
      <Button onClick={() => read.mutate(undefined)} disabled={!data?.some(item => !item.read) || read.isPending}
        startIcon={<CheckCheck size={18}/>}>
        {t('Mark all as read', 'סימון הכל כנקרא')}
      </Button>
    }/>
    <Notice error={error || read.error}/>
    {isLoading && <Loading/>}
    {data && <Panel>
      {!data.length ? <Empty>{t('No notifications yet.', 'אין התראות עדיין.')}</Empty> :
        <Stack divider={<Divider/>}>
          {data.map(item => <Stack key={item.id} gap={2} py={2} direction="row" alignItems="center">
            <Box color={item.read ? 'text.disabled' : 'primary.main'}>
              {item.kind === 'login' ? <ShieldCheck size={20}/> : <Bell size={20}/>}
            </Box>
            <Box minWidth={0} flex={1}>
              <Typography dir="auto" fontWeight={item.read ? 500 : 750} sx={{overflowWrap: 'anywhere'}}>{item.message}</Typography>
              <Typography variant="caption" color="text.secondary">
                {new Date(item.created_at).toLocaleString(language)}
              </Typography>
            </Box>
            {!item.read && <IconButton onClick={() => read.mutate(item.id)} disabled={read.isPending}
              aria-label={t('Mark as read', 'סימון כנקרא')}><Check size={19}/></IconButton>}
          </Stack>)}
        </Stack>}
    </Panel>}
  </>
}
