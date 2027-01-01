import { useState } from 'react'
import {
  Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  Divider, FormControlLabel, IconButton, MenuItem, Stack, TextField, Tooltip, Typography,
} from '@mui/material'
import { useMutation } from '@tanstack/react-query'
import {
  Bike, Calculator, Car, GraduationCap, History, House, Laptop, Pencil, Plane, Plus,
  Shield, Target, Users,
} from 'lucide-react'
import dayjs from 'dayjs'
import { api, currencies, money, useAuth, useData, useSave, useT } from './api'
import { Field, NewTransaction, type EntryPreset, type Goal } from './Transactions'
import { Empty, Loading, Notice, PageTitle, Panel, Progress } from './ui'

type Estimate = {
  estimated_date: string | null; months: number | null; remaining: string; required_monthly: string | null
}
type SavingsGoal = Goal & Estimate & {
  description: string; priority: string; shared: boolean; show_history: boolean
  start_date: string; target_date: string | null; milestones: number[]
  monthly_contribution: string; weekly_contribution: string
}
type Contribution = { id: number; member: string; date: string; amount: string; mine: boolean }
type Member = { id: number; name: string; accepted: boolean; role: 'viewer' | 'contributor' }
type Invitation = Member & { goal: number; owner: string }
type Calculation = Estimate & {
  scenarios: (Estimate & { monthly: string; weekly: string })[]
}
type Close = { close: () => void }
type GoalDialog = Close & { goal: SavingsGoal }

const icons = { Target, Bike, Car, House, Plane, Laptop, Shield, GraduationCap }
const decimal = { inputMode: 'decimal' as const, dir: 'ltr', pattern: '[0-9]{1,16}([.][0-9]{1,2})?' }
const pair = { xs: 'column', sm: 'row' } as const
const today = () => dayjs().format('YYYY-MM-DD')

function useStatuses() {
  const t = useT()
  return {
    active: t('Active', 'פעיל'), paused: t('Paused', 'מושהה'),
    completed: t('Completed', 'הושלם'), archived: t('Archived', 'בארכיון'),
  }
}

function useRoles() {
  const t = useT()
  return {
    owner: t('Owner', 'בעלות'),
    viewer: t('Viewer', 'צפייה בלבד'), contributor: t('Contributor', 'השתתפות בחיסכון'),
  }
}

function PlanFields({ goal, calculator = false }: { goal?: SavingsGoal; calculator?: boolean }) {
  const t = useT()
  const currency = useAuth(s => s.user!.currency)
  const targetDate = goal?.target_date || ''
  return <>
    <Stack direction={pair} gap={2}>
      <TextField name="target_amount" label={t('Target amount', 'סכום היעד')} required fullWidth
        defaultValue={goal?.target_amount} slotProps={{ htmlInput: decimal }} />
      <Field label={t('Currency', 'מטבע')} name="currency" disabled={!!goal && !calculator} defaultValue={goal?.currency || currency}>
        {currencies.map(code => <MenuItem key={code} value={code}>{code}</MenuItem>)}
      </Field>
    </Stack>
    <Stack direction={pair} gap={2}>
      <TextField name="monthly_contribution" label={t('Monthly contribution', 'הפקדה חודשית')} fullWidth
        defaultValue={goal?.monthly_contribution} placeholder="0.00" slotProps={{ htmlInput: decimal }} />
      <TextField name="weekly_contribution" label={t('Weekly contribution', 'הפקדה שבועית')} fullWidth
        defaultValue={goal?.weekly_contribution} placeholder="0.00" slotProps={{ htmlInput: decimal }} />
    </Stack>
    <Stack direction={pair} gap={2}>
      {calculator
        ? <TextField name="current_amount" label={t('Already saved', 'סכום שנחסך')} fullWidth
            defaultValue={goal?.current_amount} placeholder="0.00" slotProps={{ htmlInput: decimal }} />
        : <TextField name="start_date" type="date" label={t('Start date', 'תאריך התחלה')} required fullWidth
            defaultValue={goal?.start_date || today()} disabled={!!goal} />}
      <TextField name="target_date" type="date" label={t('Target date', 'תאריך יעד')} fullWidth
        defaultValue={calculator && targetDate <= today() ? '' : targetDate}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: calculator ? dayjs().add(1, 'day').format('YYYY-MM-DD') : goal?.start_date } }} />
    </Stack>
  </>
}

function planValues(form: FormData) {
  return {
    target_amount: form.get('target_amount'), target_date: form.get('target_date') || null,
    monthly_contribution: form.get('monthly_contribution') || '0',
    weekly_contribution: form.get('weekly_contribution') || '0',
  }
}

function CalculatorDialog({ goal, close }: Close & { goal?: SavingsGoal }) {
  const t = useT()
  const [currency, setCurrency] = useState('')
  const calculate = useMutation({
    mutationFn: (form: FormData) => api<Calculation>('calculator/', {
      ...planValues(form), current_amount: form.get('current_amount') || '0',
    }),
  })
  const result = calculate.data
  return <Dialog open maxWidth="sm" fullWidth onClose={close}>
    <form onSubmit={e => {
      e.preventDefault()
      const form = new FormData(e.currentTarget)
      setCurrency(String(form.get('currency')))
      calculate.mutate(form)
    }} onChange={() => calculate.reset()}>
      <DialogTitle>{t('Savings calculator', 'מחשבון חיסכון')}</DialogTitle>
      <DialogContent>
        <Stack gap={2.2}>
          <Typography variant="body2" color="text.secondary">
            {t('Estimate a timeline from today. Nothing is saved.', 'תחזית מהיום והלאה. החישוב אינו נשמר.')}
          </Typography>
          <PlanFields goal={goal} calculator />
          <Notice error={calculate.error} />
          {result && <Stack gap={1.5} aria-live="polite">
            <Divider />
            <Typography variant="h3">
              {result.estimated_date
                ? <><bdi>{result.months}</bdi> {t('months', 'חודשים')} · <bdi>{result.estimated_date}</bdi></>
                : t('Target beyond the 100-year forecast', 'היעד מחוץ לטווח התחזית של 100 שנים')}
            </Typography>
            <Typography variant="body2">
              {t('Remaining', 'יתרה ליעד')} · <bdi dir="ltr">{money(result.remaining, currency)}</bdi>
            </Typography>
            {result.required_monthly !== null && <Typography variant="body2">
              {t('Monthly amount needed by target date', 'סכום חודשי נדרש עד תאריך היעד')} · <bdi dir="ltr">{money(result.required_monthly, currency)}</bdi>
            </Typography>}
            <Typography variant="subtitle2">{t('Contribution scenarios', 'תרחישי הפקדה')}</Typography>
            {result.scenarios.map((row, index) => <Stack key={index} direction="row" gap={1} justifyContent="space-between" flexWrap="wrap">
              <Typography variant="body2">
                <bdi dir="ltr">{money(row.monthly, currency)}</bdi> {t('monthly', 'לחודש')} + <bdi dir="ltr">{money(row.weekly, currency)}</bdi> {t('weekly', 'לשבוע')}
              </Typography>
              <Typography variant="body2"><bdi>{row.estimated_date || '—'}</bdi></Typography>
            </Stack>)}
          </Stack>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t('Close', 'סגירה')}</Button>
        <Button type="submit" variant="contained" loading={calculate.isPending}>{t('Calculate', 'חישוב')}</Button>
      </DialogActions>
    </form>
  </Dialog>
}

function GoalEditor({ goal, close }: Close & { goal?: SavingsGoal }) {
  const t = useT()
  const save = useSave()
  const statuses = useStatuses()
  const [icon, setIcon] = useState(goal?.icon || 'Target')
  const [shared, setShared] = useState(!!goal?.shared)
  const iconNames = {
    Target: t('Target', 'מטרה'), Bike: t('Bike', 'אופניים'), Car: t('Car', 'רכב'), House: t('House', 'בית'),
    Plane: t('Plane', 'מטוס'), Laptop: t('Laptop', 'מחשב נייד'), Shield: t('Shield', 'מגן'), GraduationCap: t('Education', 'השכלה'),
  }
  const edit = useMutation({
    mutationFn: (form: FormData) => {
      // Leave automatic completion and reopening to the server when the target changes.
      if (goal?.status === form.get('status')) form.delete('status')
      const data = {
        ...Object.fromEntries(form), ...planValues(form), icon, shared,
        show_history: shared && form.has('show_history'),
      }
      return goal ? save('goals/' + goal.id + '/', data, 'PATCH') : save('goals/', data)
    },
    onSuccess: close,
  })
  return <Dialog open maxWidth="sm" fullWidth onClose={edit.isPending ? undefined : close}>
    <form onSubmit={e => {
      e.preventDefault()
      edit.mutate(new FormData(e.currentTarget))
    }}>
      <DialogTitle>{goal ? t('Edit goal', 'עריכת יעד') : t('New goal', 'יעד חדש')}</DialogTitle>
      <DialogContent>
        <Stack gap={2.2}>
          <TextField name="name" label={t('Goal name', 'שם היעד')} required defaultValue={goal?.name}
            slotProps={{ htmlInput: { maxLength: 80 } }} />
          <TextField name="description" label={t('Description', 'תיאור')} defaultValue={goal?.description}
            multiline maxRows={3} slotProps={{ htmlInput: { maxLength: 500 } }} />
          <PlanFields goal={goal} />
          <Typography variant="caption" color="text.secondary">
            {t('Planned amounts estimate a timeline. Use recurring rules to schedule entries.', 'סכומי ההפקדה משמשים לתחזית. לתזמון הפקדות השתמשו בכללים קבועים.')}
          </Typography>
          <Stack direction={pair} gap={2}>
            <Field name="priority" label={t('Priority', 'עדיפות')} defaultValue={goal?.priority || 'normal'}>
              <MenuItem value="low">{t('Low', 'נמוכה')}</MenuItem>
              <MenuItem value="normal">{t('Normal', 'רגילה')}</MenuItem>
              <MenuItem value="high">{t('High', 'גבוהה')}</MenuItem>
            </Field>
            {goal && <Field name="status" label={t('Status', 'מצב')} defaultValue={goal.status}>
              {Object.entries(statuses).filter(([key]) => key !== 'completed' || goal.status === key)
                .map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
            </Field>}
            <TextField name="color" label={t('Color', 'צבע')} type="color" fullWidth defaultValue={goal?.color || '#16a277'} />
          </Stack>
          <Stack role="group" aria-label={t('Icon', 'סמל')} direction="row" gap={0.5} flexWrap="wrap">
            {Object.entries(icons).map(([name, Icon]) => <IconButton key={name} aria-label={iconNames[name as keyof typeof icons]}
              aria-pressed={icon === name} onClick={() => setIcon(name)}
              sx={icon === name ? { color: 'primary.main', bgcolor: 'action.selected' } : {}}>
              <Icon size={20} />
            </IconButton>)}
          </Stack>
          <Stack>
            <FormControlLabel control={<Checkbox checked={shared} disabled={goal?.shared} onChange={e => setShared(e.target.checked)} />}
              label={t('Enable invitations', 'הפעלת הזמנות')} />
            {shared && <>
              <Typography variant="caption" color="text.secondary">
                {t('Members see this goal and its total. You can remove members once they withdraw their savings.', 'המשתתפים יראו את היעד ואת הסכום הכולל. ניתן להסיר משתתפים אחרי שמשכו את החיסכון שלהם.')}
              </Typography>
              <FormControlLabel control={<Checkbox name="show_history" defaultChecked={goal?.show_history} />}
                label={t('Show all members the names, dates and amounts in the history', 'הצגת השמות, התאריכים והסכומים בהיסטוריה לכל המשתתפים')} />
            </>}
          </Stack>
        </Stack>
        <Notice error={edit.error} />
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={edit.isPending}>{t('Cancel', 'ביטול')}</Button>
        <Button type="submit" variant="contained" loading={edit.isPending}>{t('Save goal', 'שמירת יעד')}</Button>
      </DialogActions>
    </form>
  </Dialog>
}

function GoalHistory({ goal, close }: GoalDialog) {
  const t = useT()
  const { data, error, isLoading } = useData<Contribution[]>('goals/' + goal.id + '/history/')
  return <Dialog open fullWidth maxWidth="sm" onClose={close}>
    <DialogTitle>{t('Contribution history', 'היסטוריית הפקדות')}</DialogTitle>
    <DialogContent>
      {isLoading && <Loading />}
      <Notice error={error} />
      <Stack gap={1.5}>
        {goal.role !== 'owner' && !goal.show_history &&
          <Alert severity="info">{t('Only your entries are visible.', 'רק הרישומים שלך מוצגים.')}</Alert>}
        {goal.milestones.length > 0 && <Stack direction="row" flexWrap="wrap" gap={1}>
          {goal.milestones.map(value => <Chip key={value} size="small" color="success" variant="outlined" label={value + '%'} />)}
        </Stack>}
        {data?.length === 0 && <Empty>{t('No entries yet.', 'עדיין אין רישומים.')}</Empty>}
        {data?.map(row => <Stack key={row.id} direction="row" gap={1} flexWrap="wrap" alignItems="center">
          <Typography variant="body2" color="text.secondary"><bdi>{row.date}</bdi></Typography>
          <Typography variant="body2" flex={1} sx={{ overflowWrap: 'anywhere' }}>{row.mine ? t('You', 'אני') : row.member}</Typography>
          <Typography variant="subtitle2" color={row.amount.startsWith('-') ? 'text.primary' : 'success.main'}>
            <bdi dir="ltr">{money(row.amount, goal.currency)}</bdi>
          </Typography>
        </Stack>)}
      </Stack>
    </DialogContent>
    <DialogActions><Button onClick={close}>{t('Close', 'סגירה')}</Button></DialogActions>
  </Dialog>
}

function MembershipActions({ member, owner, funded }: { member: Member; owner: boolean; funded: boolean }) {
  const t = useT()
  const roles = useRoles()
  const [confirm, setConfirm] = useState(false)
  const save = useSave()
  const update = useMutation({
    mutationFn: (action: string) => save('memberships/' + member.id + '/', { action }),
    onSuccess: () => setConfirm(false),
  })
  const next = member.role === 'viewer' ? 'contributor' : 'viewer'
  if (funded) return <Typography variant="caption" color="text.secondary">
    {t('Withdraw personal savings before changing membership.', 'יש למשוך את החיסכון האישי לפני שינוי החברות.')}
  </Typography>
  return <Box>
    <Stack direction="row" gap={0.8} flexWrap="wrap">
      {confirm ? <>
        <Button size="small" disabled={update.isPending} variant="outlined" color="error" onClick={() => update.mutate(owner ? 'remove' : 'leave')}>
          {t('Confirm', 'אישור')}
        </Button>
        <Button size="small" disabled={update.isPending} onClick={() => setConfirm(false)}>{t('Cancel', 'ביטול')}</Button>
      </> : <>
        {owner && <Button size="small" disabled={update.isPending} onClick={() => update.mutate(next)}>
          {t('Change role', 'שינוי תפקיד')} · {roles[next]}
        </Button>}
        {!owner && !member.accepted &&
          <Button size="small" variant="contained" disabled={update.isPending} onClick={() => update.mutate('accept')}>
            {t('Accept', 'קבלה')}
          </Button>}
        <Button size="small" color="error" disabled={update.isPending} onClick={() => setConfirm(true)}>
          {owner ? t('Remove', 'הסרה') : member.accepted ? t('Leave goal', 'עזיבת היעד') : t('Decline', 'דחייה')}
        </Button>
      </>}
    </Stack>
    <Notice error={update.error} />
  </Box>
}

function Members({ goal, close }: GoalDialog) {
  const t = useT()
  const roles = useRoles()
  const path = 'goals/' + goal.id + '/members/'
  const save = useSave()
  const { data, error, isLoading } = useData<(Member & { amount: string })[]>(path)
  const invite = useMutation({
    mutationFn: (form: HTMLFormElement) => save(path, Object.fromEntries(new FormData(form))),
    onSuccess: (_, form) => form.reset(),
  })
  return <Dialog open fullWidth maxWidth="sm" onClose={close}>
    <DialogTitle>{t('Goal members', 'משתתפים ביעד')}</DialogTitle>
    <DialogContent>
      <Stack component="form" gap={2} onSubmit={event => {
        event.preventDefault()
        invite.mutate(event.currentTarget)
      }}>
        <Typography variant="body2" color="text.secondary">
          {t('Both email addresses must be verified. Contributors can only withdraw their own savings.', 'שתי כתובות הדוא״ל צריכות להיות מאומתות. משתתפים יכולים למשוך רק את החיסכון שלהם.')}
        </Typography>
        <TextField name="email" label={t('Email address', 'כתובת דוא״ל')} required type="email"
          autoComplete="off" slotProps={{ htmlInput: { dir: 'ltr' } }} />
        <Field name="role" label={t('Role', 'תפקיד')} defaultValue="viewer">
          <MenuItem value="viewer">{roles.viewer}</MenuItem>
          <MenuItem value="contributor">{roles.contributor}</MenuItem>
        </Field>
        <Button type="submit" variant="contained" loading={invite.isPending}>{t('Invite member', 'הזמנת משתתף')}</Button>
        <Notice error={invite.error || error} />
        {invite.isSuccess && <Alert severity="success">{t('Invitation sent.', 'ההזמנה נשלחה.')}</Alert>}
      </Stack>
      {isLoading && <Loading />}
      {data?.map(member => <Box key={member.id} sx={{ overflowWrap: 'anywhere' }}>
        <Divider sx={{ my: 2 }} />
        <Typography variant="subtitle2">{member.name} · {roles[member.role]} · <bdi dir="ltr">{money(member.amount, goal.currency)}</bdi></Typography>
        {!member.accepted && <Typography variant="caption" color="text.secondary">{t('Invitation pending', 'הזמנה בהמתנה')}</Typography>}
        <MembershipActions member={member} owner funded={member.amount !== '0.00'} />
      </Box>)}
    </DialogContent>
    <DialogActions><Button onClick={close}>{t('Close', 'סגירה')}</Button></DialogActions>
  </Dialog>
}

function GoalCard({ goal, membership }: { goal: SavingsGoal; membership?: Invitation }) {
  const t = useT()
  const statuses = useStatuses()
  const roles = useRoles()
  const [dialog, setDialog] = useState<'edit' | 'history' | 'members' | 'calculator'>()
  const [posting, setPosting] = useState<EntryPreset>()
  const close = () => setDialog(undefined)
  const Icon = icons[goal.icon as keyof typeof icons] || Target
  const funded = goal.personal_amount !== '0.00'
  return <Panel component="article" sx={{ display: 'flex', flexDirection: 'column', gap: 1.8, overflowWrap: 'anywhere' }}>
    <Stack direction="row" alignItems="center" gap={1.5}>
      <Box sx={{ color: goal.color, bgcolor: goal.color + '19', borderRadius: '14px', display: 'flex', p: 1.4 }}>
        <Icon size={23} />
      </Box>
      <Box flex={1} minWidth={0}>
        <Typography variant="h3">{goal.name}</Typography>
        <Typography variant="caption" color="text.secondary">
          {[statuses[goal.status], goal.currency, goal.shared && roles[goal.role]].filter(Boolean).join(' · ')}
        </Typography>
      </Box>
      {goal.role === 'owner' && <Tooltip title={t('Edit goal', 'עריכת יעד')}>
        <IconButton onClick={() => setDialog('edit')}><Pencil size={17} /></IconButton>
      </Tooltip>}
    </Stack>
    {goal.description && <Typography variant="body2">{goal.description}</Typography>}
    <Stack gap={1.1}>
      <Stack direction="row" alignItems="baseline" justifyContent="space-between" gap={0.5} flexWrap="wrap">
        <Typography variant="h5">
          <bdi dir="ltr">{money(goal.current_amount, goal.currency)}</bdi>
          <Typography component="span" color="text.secondary"> / <bdi dir="ltr">{money(goal.target_amount, goal.currency)}</bdi></Typography>
        </Typography>
        <Typography variant="subtitle2"><bdi dir="ltr">{goal.progress.replace(/\.00$/, '')}%</bdi></Typography>
      </Stack>
      <Progress label={goal.name} color={goal.color} value={goal.progress} />
      {goal.shared && <Typography variant="body2">
        {t('Your savings', 'החיסכון שלך')} · <bdi dir="ltr">{money(goal.personal_amount, goal.currency)}</bdi>
      </Typography>}
      <Typography variant="body2" color="text.secondary">
        {goal.status === 'completed'
          ? t('Target reached', 'היעד הושג')
          : <>{t('Remaining', 'יתרה ליעד')} · <bdi dir="ltr">{money(goal.remaining, goal.currency)}</bdi></>}
      </Typography>
      {goal.target_date && <Typography variant="body2" color="text.secondary">
        {t('Target date', 'תאריך יעד')} · <bdi>{goal.target_date}</bdi>
      </Typography>}
      {goal.status === 'active' && goal.estimated_date && <Typography variant="body2" color="text.secondary">
        {t('Estimated finish', 'סיום משוער')} · <bdi>{goal.estimated_date}</bdi>
      </Typography>}
    </Stack>
    <Divider sx={{ mt: 'auto' }} />
    {goal.role !== 'viewer' && (goal.status === 'active' || funded) && <Stack direction="row" flexWrap="wrap" gap={1}>
      {goal.status === 'active' &&
        <Button size="small" variant="contained" startIcon={<Plus size={16} />} onClick={() => setPosting({ kind: 'contribution', goal })}>
          {t('Contribute', 'הפקדה')}
        </Button>}
      {funded && <Button size="small" variant="outlined" onClick={() => setPosting({ kind: 'release', goal })}>{t('Withdraw', 'משיכה')}</Button>}
    </Stack>}
    <Stack direction="row" flexWrap="wrap" gap={0.5}>
      <Button size="small" color="inherit" startIcon={<History size={16} />} onClick={() => setDialog('history')}>{t('History', 'היסטוריה')}</Button>
      <Button size="small" color="inherit" startIcon={<Calculator size={16} />} onClick={() => setDialog('calculator')}>{t('Calculator', 'מחשבון')}</Button>
      {goal.shared && goal.role === 'owner' && <Button size="small" color="inherit" startIcon={<Users size={16} />} onClick={() => setDialog('members')}>
        {t('Members', 'משתתפים')}
      </Button>}
    </Stack>
    {membership && <MembershipActions member={membership} owner={false} funded={funded} />}
    {dialog === 'edit' && <GoalEditor goal={goal} close={close} />}
    {dialog === 'history' && <GoalHistory goal={goal} close={close} />}
    {dialog === 'members' && <Members goal={goal} close={close} />}
    {dialog === 'calculator' && <CalculatorDialog goal={goal} close={close} />}
    {posting && <NewTransaction initial={posting} close={() => setPosting(undefined)} />}
  </Panel>
}

export function Goals() {
  const t = useT()
  const roles = useRoles()
  const [dialog, setDialog] = useState<'new' | 'calculator'>()
  const goals = useData<SavingsGoal[]>('goals/')
  const memberships = useData<Invitation[]>('memberships/')
  return <>
    <PageTitle title={t('Savings goals', 'יעדי חיסכון')}
      subtitle={t('Track what you set aside for each goal.', 'עקבו אחר החיסכון לכל יעד.')}
      action={<Stack direction="row" gap={1} flexWrap="wrap">
        <Button variant="outlined" startIcon={<Calculator size={18} />} onClick={() => setDialog('calculator')}>{t('Calculator', 'מחשבון')}</Button>
        <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => setDialog('new')}>{t('New goal', 'יעד חדש')}</Button>
      </Stack>} />
    <Notice error={goals.error || memberships.error} />
    {memberships.data?.filter(m => !m.accepted).map(m => <Panel key={m.id} role="region" aria-label={m.name} sx={{ mb: 2 }}>
      <Stack direction={pair} gap={1.5} justifyContent="space-between" alignItems={{ sm: 'center' }}>
        <Box sx={{ overflowWrap: 'anywhere' }}>
          <Typography variant="subtitle1">{t('Invitation from', 'הזמנה מאת')} {m.owner} · {m.name}</Typography>
          <Typography variant="body2" color="text.secondary">{roles[m.role]}</Typography>
        </Box>
        <MembershipActions member={m} owner={false} funded={false} />
      </Stack>
    </Panel>)}
    {goals.isLoading && <Loading />}
    {goals.data?.length === 0 && <Panel><Empty>{t('Create a goal to start saving.', 'צרו יעד כדי להתחיל לחסוך.')}</Empty></Panel>}
    <Box display="grid" gap={2.25} gridTemplateColumns="repeat(auto-fill, minmax(min(100%, 340px), 1fr))">
      {goals.data?.map(goal => <GoalCard key={goal.id} goal={goal}
        membership={memberships.data?.find(m => m.accepted && m.goal === goal.id)} />)}
    </Box>
    {dialog === 'new' && <GoalEditor close={() => setDialog(undefined)} />}
    {dialog === 'calculator' && <CalculatorDialog close={() => setDialog(undefined)} />}
  </>
}
