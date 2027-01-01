import { useState, type FormEvent } from 'react'
import {
  Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  Divider, FormControlLabel, MenuItem, Pagination, Stack, Switch, TextField, Typography,
} from '@mui/material'
import { useMutation } from '@tanstack/react-query'
import { Activity, Clock3, Search, Settings2, ShieldCheck, Users } from 'lucide-react'
import { api, currencies, useAuth, useData, usePrefs, useSave, useT } from './api'
import { Empty, Loading, Notice, PageTitle, Panel } from './ui'

type Options = { registration_open: boolean; email_enabled: boolean; default_currency: string }
type Account = {
  id: number; email: string; email_verified: boolean; is_staff: boolean
  is_demo: boolean; is_superuser: boolean; is_active: boolean
}
type Overview = {
  users: { total: number; active: number; weekly: number }
  sessions: number; goals: number; transactions: number; reports: number
  jobs: {
    total: number; failed: number; skipped: number; active_rules: number; failed_tasks: number
    worker_runs: { finished_at: string; status: string }[]
  }
  notifications: { total: number; read: number }
  health: { database: string; broker: string; checked_at: string }
  audit: { id: number; user_id: number | null; action: string; created_at: string }[]
  settings: Options
}

function AccessDialog({ account, close }: { account: Account; close: (saved?: Account) => void }) {
  const t = useT()
  const save = useSave()
  const [active, setActive] = useState(account.is_active)
  const [staff, setStaff] = useState(account.is_staff)
  const update = useMutation({
    mutationFn: () => save<Account>('admin/users/' + account.id + '/', {
      ...(active !== account.is_active && { is_active: active }),
      ...(staff !== account.is_staff && { is_staff: staff }),
    }, 'PATCH'),
    onSuccess: saved => close(saved),
  })
  return <Dialog open fullWidth maxWidth="xs" onClose={() => !update.isPending && close()}>
    <DialogTitle>{t('Account access', 'גישה לחשבון')} <bdi>#{account.id}</bdi></DialogTitle>
    <DialogContent>
      <Stack gap={1}>
        <Typography><bdi>{account.email}</bdi></Typography>
        <Notice error={update.error} />
        <FormControlLabel label={t('Active account', 'חשבון פעיל')}
          control={<Checkbox checked={active} onChange={(_, value) => setActive(value)} />} />
        <FormControlLabel label={t('Staff access', 'הרשאות צוות')}
          control={<Checkbox checked={staff} disabled={!account.email_verified && !account.is_staff}
            onChange={(_, value) => setStaff(value)} />} />
        {!account.email_verified && <Typography variant="body2" color="text.secondary">
          {t('Staff access requires a verified email.', 'הרשאות צוות דורשות כתובת דוא״ל מאומתת.')}
        </Typography>}
        <Alert severity="warning">{t('Saving changes signs this account out on all devices.',
          'שמירת השינויים תנתק את החשבון מכל המכשירים.')}</Alert>
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button disabled={update.isPending} onClick={() => close()}>{t('Cancel', 'ביטול')}</Button>
      <Button variant="contained" onClick={() => update.mutate()} loading={update.isPending}
        disabled={active === account.is_active && staff === account.is_staff}>
        {t('Save access', 'שמירת הרשאות')}
      </Button>
    </DialogActions>
  </Dialog>
}

function Accounts({ editable }: { editable: boolean }) {
  const t = useT()
  const [page, setPage] = useState(1)
  const [matches, setMatches] = useState<Account[]>()
  const [selected, setSelected] = useState<Account>()
  const listing = useData<{ count: number; results: Account[] }>('admin/users/?page=' + page)
  const lookup = useMutation({
    mutationFn: (email: string) => api<Account[]>('admin/users/', { email }),
    onSuccess: setMatches,
  })
  function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    lookup.mutate(String(new FormData(event.currentTarget).get('email')))
    event.currentTarget.reset()
  }
  const results = matches ?? listing.data?.results
  return <Panel>
    <Stack gap={2}>
      <Stack direction="row" gap={1} alignItems="center">
        <Users size={20} /><Typography variant="h2">{t('Accounts', 'חשבונות')}</Typography>
      </Stack>
      <Stack component="form" direction={{ xs: 'column', sm: 'row' }} gap={1} onSubmit={find}>
        <TextField name="email" type="email" required fullWidth autoComplete="off"
          label={t('Full email address', 'כתובת דוא״ל מלאה')} slotProps={{ htmlInput: { dir: 'ltr', maxLength: 254 } }} />
        <Button type="submit" startIcon={<Search size={16} />} loading={lookup.isPending} variant="outlined">
          {t('Search', 'חיפוש')}
        </Button>
        {matches && <Button disabled={lookup.isPending} onClick={() => { setMatches(undefined); lookup.reset() }}>
          {t('Clear', 'ניקוי')}
        </Button>}
      </Stack>
      <Notice error={lookup.error || listing.error} />
      {listing.isLoading && <Loading />}
      {results?.length === 0 && <Empty>{t('No matching accounts.', 'לא נמצאו חשבונות תואמים.')}</Empty>}
      <Stack divider={<Divider />}>
        {results?.map(account => <Stack key={account.id} direction="row" alignItems="center" gap={1.25}
          flexWrap="wrap" py={1.5}>
          <Stack flex={1} minWidth={130}>
            <Typography variant="subtitle2"><bdi>#{account.id} · {account.email}</bdi></Typography>
            <Typography variant="caption" color="text.secondary">
              {account.is_superuser ? t('Administrator', 'מנהל מערכת') : account.is_staff ?
                t('Staff', 'צוות') : t('Member', 'משתמש')}
              {account.is_demo && ' · ' + t('Demo', 'הדגמה')}
            </Typography>
          </Stack>
          <Chip variant="outlined" size="small" color={account.is_active ? 'success' : 'default'}
            label={account.is_active ? t('Active', 'פעיל') : t('Disabled', 'מושבת')} />
          {editable && !account.is_superuser && !account.is_demo &&
            <Button size="small" onClick={() => setSelected(account)} disabled={lookup.isPending}>
              {t('Manage', 'ניהול')}
            </Button>}
        </Stack>)}
      </Stack>
      {!matches && listing.data && listing.data.count > 20 &&
        <Pagination size="small" count={Math.ceil(listing.data.count / 20)} onChange={(_, value) => setPage(value)}
          page={page} siblingCount={0} />}
    </Stack>
    {selected && <AccessDialog account={selected} close={saved => {
      setSelected(undefined)
      if (saved && matches) setMatches([saved])
    }} />}
  </Panel>
}

function OptionsForm({ options }: { options: Options }) {
  const t = useT()
  const save = useSave()
  const update = useMutation({
    mutationFn: (form: FormData) => save('admin/settings/', {
      registration_open: form.has('registration_open'),
      email_enabled: form.has('email_enabled'),
      default_currency: form.get('default_currency'),
    }, 'PATCH'),
  })
  return <Panel>
    <Stack component="form" gap={1.75} onSubmit={event => {
      event.preventDefault()
      update.mutate(new FormData(event.currentTarget))
    }} onChange={() => update.reset()}>
      <Stack direction="row" alignItems="center" gap={1}>
        <Settings2 size={20} /><Typography variant="h2">{t('System settings', 'הגדרות מערכת')}</Typography>
      </Stack>
      <Notice error={update.error} />
      <FormControlLabel control={<Switch name="registration_open" defaultChecked={options.registration_open} />}
        label={t('Allow new registrations', 'לאפשר הרשמה חדשה')} />
      <FormControlLabel control={<Switch name="email_enabled" defaultChecked={options.email_enabled} />}
        label={t('Allow email notifications', 'לאפשר התראות בדוא״ל')} />
      <TextField select name="default_currency" defaultValue={options.default_currency}
        label={t('Default currency for new accounts', 'מטבע ברירת מחדל לחשבונות חדשים')}>
        {currencies.map(code => <MenuItem key={code} value={code}>{code}</MenuItem>)}
      </TextField>
      {update.isSuccess && <Alert severity="success">{t('System settings saved.', 'הגדרות המערכת נשמרו.')}</Alert>}
      <Button variant="contained" type="submit" loading={update.isPending}>{t('Save settings', 'שמירת הגדרות')}</Button>
    </Stack>
  </Panel>
}

function Operations({ data }: { data: Overview }) {
  const t = useT()
  const language = usePrefs(state => state.language)
  const { health, jobs, notifications } = data
  function status(value: string) {
    if (value === 'ok' || value === 'SUCCESS') return t('OK', 'תקין')
    if (value === 'unconfigured') return t('Not configured', 'לא הוגדר')
    if (value === 'unavailable') return t('Unavailable', 'לא זמין')
    if (value === 'FAILURE') return t('Failed', 'נכשל')
    return value
  }
  return <Panel>
    <Stack gap={1.5}>
      <Stack direction="row" alignItems="center" gap={1}>
        <Activity size={20} /><Typography variant="h2">{t('Operations', 'תפעול')}</Typography>
      </Stack>
      <Stack direction="row" flexWrap="wrap" gap={1}>
        <Chip size="small" color="success" variant="outlined"
          label={t('Database', 'מסד נתונים') + ' · ' + status(health.database)} />
        <Chip size="small" color={health.broker === 'ok' ? 'success' : 'default'} variant="outlined"
          label={'Redis · ' + status(health.broker)} />
      </Stack>
      <Typography variant="subtitle2">{t('Last 24 hours', 'ב־24 השעות האחרונות')}</Typography>
      {[
        [t('Rule executions', 'הרצות כללים'), jobs.total],
        [t('Skipped executions', 'הרצות שדולגו'), jobs.skipped],
        [t('Failed executions', 'הרצות שנכשלו'), jobs.failed],
        [t('Failed background tasks', 'משימות רקע שנכשלו'), jobs.failed_tasks],
        [t('Notifications read / sent', 'התראות שנקראו / נשלחו'), notifications.read + ' / ' + notifications.total],
      ].map(([label, value]) => <Stack key={label} direction="row" justifyContent="space-between" gap={1}>
        <Typography variant="body2" color="text.secondary">{label}</Typography>
        <Typography variant="subtitle2"><bdi>{value}</bdi></Typography>
      </Stack>)}
      <Divider />
      <Stack direction="row" gap={1} alignItems="center">
        <Clock3 size={16} /><Typography variant="subtitle2">{t('Recent worker runs', 'הרצות רקע אחרונות')}</Typography>
      </Stack>
      {!jobs.worker_runs.length && <Typography variant="body2" color="text.secondary">
        {t('No runs recorded yet.', 'טרם נרשמו הרצות.')}
      </Typography>}
      {jobs.worker_runs.map((job, index) => <Stack key={index} direction="row" justifyContent="space-between">
        <Typography variant="body2">{new Date(job.finished_at).toLocaleString(language)}</Typography>
        <Typography variant="body2">{status(job.status)}</Typography>
      </Stack>)}
    </Stack>
  </Panel>
}

function AuditTrail({ events }: { events: Overview['audit'] }) {
  const t = useT()
  const language = usePrefs(state => state.language)
  const labels: Record<string, string> = {
    'auth.register': t('Registration', 'הרשמה'),
    'auth.register_google': t('Google registration', 'הרשמה דרך Google'),
    'auth.login': t('Sign-in', 'כניסה'),
    'auth.internal_login': t('Internal sign-in', 'כניסה למערכת הניהול'),
    'auth.logout': t('Sign-out', 'יציאה'),
    'auth.verify': t('Email verified', 'דוא״ל אומת'),
    'auth.reset_password': t('Password reset', 'איפוס סיסמה'),
    'auth.revoke_session': t('Session revoked', 'ביטול התחברות'),
    'auth.totp_enabled': t('Authenticator enabled', 'הפעלת אפליקציית אימות'),
    'auth.totp_disabled': t('Authenticator disabled', 'ביטול אפליקציית אימות'),
    'profile.update': t('Profile updated', 'עדכון פרופיל'),
    'profile.export': t('Data exported', 'ייצוא נתונים'),
    'profile.delete': t('Account deleted', 'מחיקת חשבון'),
    'admin.update_user': t('Account access updated', 'עדכון הרשאות חשבון'),
    'admin.settings': t('System settings changed', 'שינוי הגדרות מערכת'),
  }
  return <Panel>
    <Stack direction="row" gap={1} alignItems="center" mb={1}>
      <ShieldCheck size={20} /><Typography variant="h2">{t('Security activity', 'פעילות אבטחה')}</Typography>
    </Stack>
    {!events.length && <Empty>{t('No recent activity.', 'אין פעילות אחרונה.')}</Empty>}
    <Stack divider={<Divider />} sx={{ maxHeight: 400, overflow: 'auto' }}>
      {events.map(event => <Stack direction="row" key={event.id} py={1.3} gap={1} justifyContent="space-between">
        <Box>
          <Typography variant="subtitle2">{labels[event.action] ?? event.action}</Typography>
          <Typography variant="caption" color="text.secondary">
            {new Date(event.created_at).toLocaleString(language)}
          </Typography>
        </Box>
        {event.user_id && <Typography variant="body2"><bdi>#{event.user_id}</bdi></Typography>}
      </Stack>)}
    </Stack>
  </Panel>
}

export function Admin() {
  const t = useT()
  const user = useAuth(state => state.user)
  const { data, error, isLoading } = useData<Overview>(user?.is_staff ? 'admin/overview/' : '')
  if (!user?.is_staff) return null
  return <>
    <PageTitle title={t('Administration', 'ניהול')}
      subtitle={t('System health, account access and recent activity.', 'מצב המערכת, הרשאות חשבונות ופעילות אחרונה.')} />
    <Notice error={error} />
    {isLoading && <Loading />}
    {data && <Stack gap={2.5}>
      <Box display="grid" gap={1.5} gridTemplateColumns={{ xs: 'repeat(2, minmax(0,1fr))', lg: 'repeat(4, minmax(0,1fr))' }}>
        {[
          [t('Total accounts', 'סך החשבונות'), data.users.total],
          [t('Active accounts', 'חשבונות פעילים'), data.users.active],
          [t('Signed in this week', 'נכנסו השבוע'), data.users.weekly],
          [t('Open sessions', 'חיבורים פעילים'), data.sessions],
          [t('Transactions', 'פעולות'), data.transactions],
          [t('Savings goals', 'יעדי חיסכון'), data.goals],
          [t('Reports', 'דוחות'), data.reports],
          [t('Active rules', 'כללים פעילים'), data.jobs.active_rules],
        ].map(([label, value]) => <Panel key={label} sx={{ p: 2 }}>
          <Typography variant="body2" color="text.secondary">{label}</Typography>
          <Typography variant="h4" mt={0.75}>{value}</Typography>
        </Panel>)}
      </Box>
      <Box display="grid" alignItems="start" gap={2.5} gridTemplateColumns={{ xs: '1fr', lg: '1.15fr 1fr' }}>
        <Stack gap={2.5}>
          <Accounts editable={user.is_superuser} />
          <AuditTrail events={data.audit} />
        </Stack>
        <Stack gap={2.5}>
          <Operations data={data} />
          {user.is_superuser && <OptionsForm options={data.settings} />}
        </Stack>
      </Box>
    </Stack>}
  </>
}
