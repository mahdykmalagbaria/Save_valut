import { useState, type FormEvent } from 'react'
import {
  Autocomplete, Box, Button, Chip, Dialog, DialogActions, DialogContent,
  DialogTitle, Divider, MenuItem, Pagination, Stack, TextField, Typography,
} from '@mui/material'
import { CalendarClock, History, Pencil, Plus } from 'lucide-react'
import dayjs from 'dayjs'
import { currencies, money, useAuth, useData, useSave, useT } from './api'
import { Empty, Loading, Notice, PageTitle, Panel, Progress } from './ui'
import { Field, useCategory, type Goal, type Wallet } from './Transactions'

const cards = { display: 'grid', gap: 2.25, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))' }
const dateFormat = 'YYYY-MM-DD'
const decimalInput = { inputMode: 'decimal' as const, pattern: '[0-9]{1,16}([.][0-9]{1,2})?' }

function Currency({ value, onChange }: { value: string; onChange: (currency: string) => void }) {
  const t = useT()
  return <Field label={t('Currency', 'מטבע')} value={value} onChange={e => onChange(e.target.value)}>
    {currencies.map(code => <MenuItem key={code} value={code}>{code}</MenuItem>)}
  </Field>
}

function Category({ income = false, initial = '' }: { income?: boolean; initial?: string }) {
  const t = useT()
  const label = useCategory()
  const options = income ? ['Salary', 'Freelance', 'Business', 'Gifts', 'Other'] :
    ['Food', 'Transportation', 'Shopping', 'Rent', 'Bills', 'Entertainment', 'Health', 'Education', 'Other']
  const [value, setValue] = useState(label(initial))
  const category = options.find(option => label(option) === value) || value
  return <>
    <input type="hidden" name="category" value={category} />
    <Autocomplete freeSolo options={options.map(label)} inputValue={value}
      onInputChange={(_, text) => setValue(text)}
      renderInput={props => <TextField {...props} label={income ? t('Source', 'מקור') : t('Category', 'קטגוריה')} />} />
  </>
}

type Budget = {
  id: number; name: string; wallet: number | null; currency: string; category: string
  period: 'monthly' | 'weekly'; thresholds: number[]; start: string; end: string
  limit: string; spent: string; remaining: string; percentage: string; forecast: string
}

function BudgetDialog({ budget, close }: { budget?: Budget; close: () => void }) {
  const t = useT()
  const save = useSave()
  const user = useAuth(s => s.user)
  const wallets = useData<Wallet[]>('wallets/')
  const [currency, setCurrency] = useState(budget?.currency || user!.currency)
  const [wallet, setWallet] = useState(String(budget?.wallet || ''))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const thresholds = String(values.thresholds).split(',').map(n => n.trim()).filter(Boolean)
    setBusy(true)
    try {
      const body = { ...values, thresholds, currency, wallet: wallet || null }
      if (budget) await save('budgets/' + budget.id + '/', body, 'PATCH')
      else await save('budgets/', body)
      close()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  return <Dialog open fullWidth maxWidth="xs" onClose={close}>
    <form onSubmit={submit}>
      <DialogTitle>{budget ? t('Edit budget', 'עריכת תקציב') : t('New budget', 'תקציב חדש')}</DialogTitle>
      <DialogContent>
        <Stack gap={2.2}>
          <TextField label={t('Budget name', 'שם התקציב')} name="name" required defaultValue={budget?.name} />
          <Field label={t('Period', 'תקופה')} name="period" defaultValue={budget?.period || 'monthly'}>
            <MenuItem value="monthly">{t('Monthly', 'חודשי')}</MenuItem>
            <MenuItem value="weekly">{t('Weekly', 'שבועי')}</MenuItem>
          </Field>
          <Currency value={currency} onChange={code => { setCurrency(code); setWallet('') }} />
          <TextField label={t('Spending limit', 'מגבלת הוצאות')} required name="limit" defaultValue={budget?.limit}
            slotProps={{ htmlInput: decimalInput }} />
          <Field label={t('Wallet', 'ארנק')} value={wallet} onChange={e => setWallet(e.target.value)}
            slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}>
            <MenuItem value="">{t('All wallets', 'כל הארנקים')}</MenuItem>
            {wallets.data?.filter(w => w.currency === currency && w.status === 'active').map(w =>
              <MenuItem key={w.id} value={String(w.id)}>{w.name}</MenuItem>)}
          </Field>
          <Stack gap={0.5}>
            <Category initial={budget?.category} />
            <Typography variant="caption" color="text.secondary">{t('Leave blank for all categories.', 'שדה ריק כולל את כל הקטגוריות.')}</Typography>
          </Stack>
          <TextField label={t('Alert thresholds (%)', 'ספי התראות (%)')} name="thresholds"
            defaultValue={budget ? budget.thresholds.join(', ') : '50, 80, 100'}
            helperText={t('Separate percentages with commas. Leave blank for no alerts.', 'הפרדה בפסיקים. שדה ריק מבטל התראות.')} />
        </Stack>
        <Notice error={error || wallets.error} />
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t('Cancel', 'ביטול')}</Button>
        <Button type="submit" variant="contained" disabled={busy}>{t('Save budget', 'שמירת תקציב')}</Button>
      </DialogActions>
    </form>
  </Dialog>
}

export function Budgets() {
  const t = useT()
  const category = useCategory()
  const budgets = useData<Budget[]>('budgets/')
  const wallets = useData<Wallet[]>('wallets/')
  const [editing, setEditing] = useState<Budget | 'new'>()
  return <>
    <PageTitle title={t('Budgets', 'תקציבים')}
      subtitle={t('Forecasts use your recorded spending pace and may change.', 'התחזית מבוססת על קצב ההוצאות שנרשמו ועשויה להשתנות.')}
      action={<Button startIcon={<Plus size={18} />} variant="contained" onClick={() => setEditing('new')}>{t('New budget', 'תקציב חדש')}</Button>} />
    <Notice error={budgets.error || wallets.error} />
    {budgets.isLoading && <Loading />}
    {budgets.data?.length === 0 && <Panel><Empty>{t('Set a spending limit to track a week or a month.', 'הגדירו מגבלת הוצאות למעקב שבועי או חודשי.')}</Empty></Panel>}
    <Box sx={cards}>
      {budgets.data?.map(b => {
        const over = b.remaining.startsWith('-')
        const wallet = wallets.data?.find(w => w.id === b.wallet)
        return <Panel key={b.id}>
          <Stack gap={2}>
            <Stack direction="row" justifyContent="space-between" alignItems="start" gap={1}>
              <Box>
                <Typography variant="h3" sx={{ overflowWrap: 'anywhere' }}>{b.name}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {[b.period === 'monthly' ? t('Monthly', 'חודשי') : t('Weekly', 'שבועי'), wallet?.name, category(b.category)].filter(Boolean).join(' · ')}
                </Typography>
              </Box>
              <Button size="small" startIcon={<Pencil size={14} />} onClick={() => setEditing(b)}>{t('Edit', 'עריכה')}</Button>
            </Stack>
            <Stack gap={1.25}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap">
                <Typography variant="h5" dir="ltr">{money(b.spent, b.currency)}
                  <Typography component="span" color="text.secondary"> / {money(b.limit, b.currency)}</Typography>
                </Typography>
                <Chip label={b.percentage + '%'} size="small" color={over ? 'error' : 'primary'} variant="outlined" />
              </Stack>
              <Progress label={b.name} value={b.percentage} color={over ? 'error.main' : undefined} />
              <Typography variant="caption" color="text.secondary" dir="ltr">{b.start} – {b.end}</Typography>
            </Stack>
            <Divider />
            <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1}>
              <Box>
                <Typography variant="body2" color="text.secondary">{t('Remaining', 'יתרה')}</Typography>
                <Typography variant="subtitle1" color={over ? 'error.main' : 'text.primary'}><bdi>{money(b.remaining, b.currency)}</bdi></Typography>
              </Box>
              <Box>
                <Typography variant="body2" color="text.secondary">{t('Forecast', 'תחזית')}</Typography>
                <Typography variant="subtitle1"><bdi>{money(b.forecast, b.currency)}</bdi></Typography>
              </Box>
            </Stack>
          </Stack>
        </Panel>
      })}
    </Box>
    {editing && <BudgetDialog budget={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)} />}
  </>
}

type Rule = {
  id: number; name: string; amount: string; currency: string; goal: number | null; wallet: number
  kind: 'expense' | 'income' | 'savings' | 'percentage' | 'round_up'
  frequency: 'daily' | 'weekly' | 'monthly' | 'payday' | 'custom'
  interval_days: number; next_run: string; active: boolean
}
type Execution = { id: number; executed_at: string; status: 'success' | 'failed' | 'skipped' }
function useRuleLabels() {
  const t = useT()
  return {
    kinds: {
      savings: t('Fixed savings', 'חיסכון קבוע'),
      percentage: t('Percentage of income', 'אחוז מהכנסה'),
      round_up: t('Round up spending', 'עיגול הוצאות'),
      income: t('Recurring income', 'הכנסה קבועה'),
      expense: t('Recurring expense', 'הוצאה קבועה'),
    },
    frequencies: {
      daily: t('Daily', 'יומי'), weekly: t('Weekly', 'שבועי'), monthly: t('Monthly', 'חודשי'),
      payday: t('Monthly payday', 'יום המשכורת החודשי'), custom: t('Custom interval', 'מרווח מותאם אישית'),
    },
  }
}

function RuleDialog({ close }: { close: () => void }) {
  const t = useT()
  const { kinds, frequencies } = useRuleLabels()
  const save = useSave()
  const wallets = useData<Wallet[]>('wallets/')
  const goals = useData<(Goal & { role: string })[]>('goals/')
  const [kind, setKind] = useState<Rule['kind']>('savings')
  const [frequency, setFrequency] = useState('monthly')
  const [walletId, setWalletId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const wallet = wallets.data?.find(w => String(w.id) === walletId)
  const eligible = goals.data?.filter(g => g.currency === wallet?.currency && g.role === 'owner' && g.status === 'active')
  const triggered = ['round_up', 'percentage'].includes(kind)
  const saving = triggered || kind === 'savings'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    try {
      await save('rules/', { ...form, kind, wallet: walletId, frequency: triggered ? 'monthly' : frequency })
      close()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return <Dialog open fullWidth maxWidth="xs" onClose={close}>
    <form onSubmit={submit}>
      <DialogTitle>{t('New rule', 'כלל חדש')}</DialogTitle>
      <DialogContent>
        <Stack gap={2.2}>
          <TextField label={t('Rule name', 'שם הכלל')} name="name" required />
          <Field label={t('Record', 'סוג רישום')} value={kind} onChange={e => setKind(e.target.value as Rule['kind'])}>
            {Object.entries(kinds).map(([key, name]) => <MenuItem key={key} value={key}>{name}</MenuItem>)}
          </Field>
          <Field label={t('Wallet', 'ארנק')} required value={walletId} onChange={e => setWalletId(e.target.value)}>
            {wallets.data?.filter(w => w.status === 'active').map(w =>
              <MenuItem key={w.id} value={String(w.id)}>{w.name} · {w.currency}</MenuItem>)}
          </Field>
          {saving ? <Field key={walletId} required name="goal" defaultValue="" label={t('Savings goal', 'יעד חיסכון')}
            disabled={!wallet} helperText={wallet && !eligible?.length && t('Create an active goal in this currency first.', 'תחילה יש ליצור יעד פעיל במטבע זה.')}>
            {eligible?.map(goal => <MenuItem key={goal.id} value={goal.id}>{goal.name}</MenuItem>)}
          </Field> : <Category key={kind} income={kind === 'income'} />}
          <TextField required name="amount" key={'amount-' + kind} slotProps={{ htmlInput: decimalInput }}
            label={kind === 'percentage' ? t('Percentage (%)', 'אחוז מההכנסה (%)') :
              kind === 'round_up' ? t('Round up to a multiple of', 'עיגול כלפי מעלה לכפולות של') : t('Amount', 'סכום')}
            helperText={kind === 'round_up' ? t('For example, a step of 1 saves 0.30 on 4.70 spent.', 'לדוגמה, מדרגה של 1 חוסכת 0.30 על הוצאה של 4.70.') :
              kind === 'percentage' ? t('Applies to each income entry in this wallet.', 'חל על כל הכנסה שנרשמת בארנק זה.') : wallet?.currency} />
          {!triggered && <Field label={t('Repeat', 'תדירות')} value={frequency} onChange={e => setFrequency(e.target.value)}>
            {Object.entries(frequencies).map(([key, name]) => <MenuItem key={key} value={key}>{name}</MenuItem>)}
          </Field>}
          {!triggered && frequency === 'custom' && <TextField name="interval_days" required type="number"
            label={t('Days between entries', 'ימים בין רישומים')} slotProps={{ htmlInput: { min: 1, max: 3650 } }} />}
          <TextField type="date" name="next_run" required label={triggered ? t('Start date', 'תאריך התחלה') : t('First entry', 'תאריך רישום ראשון')}
            defaultValue={dayjs().format(dateFormat)} slotProps={{ htmlInput: { min: dayjs().format(dateFormat) } }} />
        </Stack>
        <Notice error={error || goals.error || wallets.error} />
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t('Cancel', 'ביטול')}</Button>
        <Button type="submit" disabled={busy || !wallet || (saving && !eligible?.length)} variant="contained">{t('Create rule', 'יצירת כלל')}</Button>
      </DialogActions>
    </form>
  </Dialog>
}

function RuleHistory({ rule, close }: { rule: Rule; close: () => void }) {
  const t = useT()
  const [page, setPage] = useState(1)
  const { data, error, isLoading } = useData<{ count: number; results: Execution[] }>('rules/' + rule.id + '/history/?page=' + page)
  const statuses = { success: t('Recorded', 'נרשם'), failed: t('Failed', 'נכשל'), skipped: t('Skipped', 'דולג') }
  return <Dialog open fullWidth maxWidth="xs" onClose={close}>
    <DialogTitle>{rule.name}</DialogTitle>
    <DialogContent>
      <Notice error={error} />
      {isLoading && <Loading />}
      {data?.count === 0 && <Empty>{t('No executions yet.', 'עדיין אין הפעלות.')}</Empty>}
      <Stack gap={1.5} divider={<Divider />}>
        {data?.results.map(row => <Box key={row.id}>
          <Stack direction="row" justifyContent="space-between" gap={2}>
            <Typography dir="ltr">{dayjs(row.executed_at).format('DD/MM/YYYY HH:mm')}</Typography>
            <Chip size="small" color={row.status === 'success' ? 'success' : row.status === 'failed' ? 'error' : 'default'} label={statuses[row.status]} />
          </Stack>
          {row.status === 'failed' && <Typography variant="caption">{t('Check your wallet balance and goal status.', 'יש לבדוק את יתרת הארנק ואת מצב היעד.')}</Typography>}
        </Box>)}
      </Stack>
      {data && data.count > 25 && <Pagination sx={{ mt: 2 }} page={page} count={Math.ceil(data.count / 25)} onChange={(_, p) => setPage(p)} />}
    </DialogContent>
    <DialogActions><Button onClick={close}>{t('Close', 'סגירה')}</Button></DialogActions>
  </Dialog>
}

export function Rules() {
  const t = useT()
  const { kinds, frequencies } = useRuleLabels()
  const save = useSave()
  const rules = useData<Rule[]>('rules/')
  const wallets = useData<Wallet[]>('wallets/')
  const goals = useData<Goal[]>('goals/')
  const [adding, setAdding] = useState(false)
  const [history, setHistory] = useState<Rule>()
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  async function toggle(rule: Rule) {
    setBusy(true)
    setError(undefined)
    try { await save('rules/' + rule.id + '/', { active: !rule.active }, 'PATCH') }
    catch (err) { setError(err) }
    finally { setBusy(false) }
  }
  return <>
    <PageTitle title={t('Recurring rules', 'כללים קבועים')}
      subtitle={t('Schedule entries in SaveVault. These rules never move real money.', 'תזמון רישומים ב־SaveVault בלבד. הכללים אינם מעבירים כסף אמיתי.')}
      action={<Button startIcon={<Plus size={18} />} variant="contained" onClick={() => setAdding(true)}>{t('New rule', 'כלל חדש')}</Button>} />
    <Notice error={rules.error || wallets.error || goals.error || error} />
    {rules.isLoading && <Loading />}
    {rules.data?.length === 0 && <Panel><Empty>{t('Add a regular bill, income or savings rule.', 'הוסיפו חשבון קבוע, הכנסה או כלל חיסכון.')}</Empty></Panel>}
    <Box sx={cards}>
      {rules.data?.map(rule => {
        const wallet = wallets.data?.find(w => w.id === rule.wallet)
        const goal = goals.data?.find(g => g.id === rule.goal)
        const triggered = ['round_up', 'percentage'].includes(rule.kind)
        return <Panel key={rule.id}>
          <Stack gap={1.75}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
              <Typography variant="h3" sx={{ overflowWrap: 'anywhere' }}>{rule.name}</Typography>
              <Chip color={rule.active ? 'success' : 'default'} size="small" variant="outlined"
                label={rule.active ? t('Active', 'פעיל') : t('Paused', 'מושהה')} />
            </Stack>
            <Box>
              <Typography variant="h4"><bdi>{rule.kind === 'percentage' ? rule.amount + '%' : money(rule.amount, rule.currency)}</bdi></Typography>
              <Typography variant="body2" color="text.secondary">{[kinds[rule.kind], wallet?.name, goal?.name].filter(Boolean).join(' · ')}</Typography>
            </Box>
            <Stack direction="row" gap={1} alignItems="center">
              <CalendarClock size={16} />
              <Typography variant="body2">{triggered ? t('From', 'החל מ־') : rule.frequency === 'custom' ?
                t('Every ' + rule.interval_days + ' days', 'כל ' + rule.interval_days + ' ימים') : frequencies[rule.frequency]} · <bdi>{rule.next_run}</bdi></Typography>
            </Stack>
            <Divider />
            <Stack direction="row" justifyContent="space-between">
              <Button size="small" startIcon={<History size={16} />} onClick={() => setHistory(rule)}>{t('History', 'היסטוריה')}</Button>
              <Button size="small" variant="outlined" disabled={busy} onClick={() => toggle(rule)}>
                {rule.active ? t('Pause', 'השהיה') : t('Resume', 'הפעלה מחדש')}
              </Button>
            </Stack>
          </Stack>
        </Panel>
      })}
    </Box>
    {adding && <RuleDialog close={() => setAdding(false)} />}
    {history && <RuleHistory rule={history} close={() => setHistory(undefined)} />}
  </>
}
