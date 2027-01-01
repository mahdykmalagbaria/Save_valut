import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Alert, Autocomplete, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent,
  DialogTitle, FormControlLabel, InputAdornment, MenuItem, Pagination, Stack, TextField,
  Typography, type TextFieldProps,
} from '@mui/material'
import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import dayjs from 'dayjs'
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, BriefcaseBusiness, Car, Coffee, Download, FileImage,
  GraduationCap, HeartPulse, House, PiggyBank, Plus, Receipt, RotateCcw, Search, ShoppingBag,
  Soup, Ticket, Upload, WalletCards,
} from 'lucide-react'
import { api, download, money, useData, usePrefs, useSave, useT } from './api'
import { Empty, Loading, Notice, PageTitle, Panel } from './ui'

export type Wallet = {
  id: number
  name: string
  kind: 'main' | 'cash' | 'bank' | 'savings' | 'emergency' | 'custom'
  currency: string
  color: string
  icon: string
  status: 'active' | 'archived'
  allow_negative: boolean
  balance: string
  created_at: string
}
const kinds = ['expense','income','transfer','deposit','withdrawal','contribution','release'] as const
type Kind = typeof kinds[number]

export interface Transaction {
  id: number
  wallet: number
  wallet_name: string
  destination_name: string
  destination_currency?: string
  goal_name: string
  kind: Kind | 'reversal'
  amount: string
  currency: string
  notes: string
  category: string
  tags: string[]
  recurring: boolean
  date: string
  reversed: boolean
  receipt: boolean
  rate: string | null
  rate_date: string | null
  converted_amount: string | null
}

export interface TransactionsPage { results: Transaction[]; count: number }
export type Goal = {
  id: number; name: string; status: 'active' | 'paused' | 'archived' | 'completed'
  currency: string; color: string; icon: string
  current_amount: string; target_amount: string; progress: string
  role: 'owner' | 'contributor' | 'viewer'; personal_amount: string
}

function useLabels() {
  const t = useT()
  return {
    expense: t('Expense', 'הוצאה'), income: t('Income', 'הכנסה'), transfer: t('Transfer', 'העברה'),
    deposit: t('Deposit', 'הפקדה'), withdrawal: t('Withdrawal', 'משיכה'), contribution: t('Goal contribution', 'הפקדה ליעד'),
    release: t('Goal withdrawal', 'משיכה מיעד'), reversal: t('Reversal', 'ביטול'),
  }
}

export function Field({ children, ...props }: TextFieldProps & { children?: ReactNode }) {
  return <TextField select fullWidth {...props}>{children}</TextField>
}

const categories = {
  Food: ['מזון', Soup], Transportation: ['תחבורה', Car], Shopping: ['קניות', ShoppingBag],
  Rent: ['שכירות', House], Bills: ['חשבונות', Receipt], Entertainment: ['בידור', Ticket],
  Health: ['בריאות', HeartPulse], Education: ['חינוך', GraduationCap], Coffee: ['קפה', Coffee],
  Salary: ['משכורת', BriefcaseBusiness], Freelance: ['פרילנס', BriefcaseBusiness],
  Business: ['עסק', BriefcaseBusiness], Gifts: ['מתנות', ShoppingBag], Other: ['אחר', WalletCards],
} as const
export function useCategory() {
  const t = useT()
  return (name: string) => t(name, categories[name as keyof typeof categories]?.[0] || name)
}

const schema = z.object({
  kind: z.enum(kinds),
  wallet: z.string().min(1),
  destination: z.string(),
  goal: z.string(),
  amount: z.string().regex(/^(?!0+(?:\.0{1,2})?$)\d{1,16}(?:\.\d{1,2})?$/),
  date: z.string().min(1),
  category: z.string().max(100),
  notes: z.string().max(500),
  tags: z.string(),
  recurring: z.boolean(),
})
type Form = z.infer<typeof schema>
const income = ['Salary', 'Freelance', 'Business', 'Gifts', 'Other']
const expenses = ['Food', 'Transportation', 'Shopping', 'Rent', 'Bills', 'Entertainment', 'Health', 'Education', 'Other']

function useReceipt() {
  const t = useT()
  const [file, setFile] = useState<File>()
  const save = useSave()
  async function upload(id: number) {
    if (!file) return
    const form = new FormData()
    form.append('file', file)
    await save('transactions/' + id + '/receipt/', form)
  }
  const field = <Button variant="outlined" component="label" startIcon={<FileImage size={17} />} sx={{ overflowWrap: 'anywhere' }}>
    {file?.name || t('Attach receipt', 'צירוף קבלה')}
    <input type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={event => setFile(event.target.files?.[0])} />
  </Button>
  return { file, field, upload }
}

export type EntryPreset =
  | { wallet?: number; kind?: Kind; goal?: never }
  | { wallet?: never; kind: 'contribution' | 'release'; goal: Goal }

export function NewTransaction({ initial = {}, close }: { initial?: EntryPreset; close: () => void }) {
  const t = useT()
  const names = useLabels()
  const categoryLabel = useCategory()
  const wallets = useData<Wallet[]>('wallets/')
  const active = wallets.data?.filter(w => w.status === 'active' &&
    (!initial.goal || initial.goal.currency === w.currency)) || []
  const [error, setError] = useState<unknown>()
  const [posted, setPosted] = useState<number>()
  const [key, setKey] = useState(() => crypto.randomUUID())
  const receipt = useReceipt()
  const save = useSave()
  const { control, register, watch, handleSubmit, setValue, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      kind: initial.kind || 'expense', wallet: String(initial.wallet || ''), goal: String(initial.goal?.id || ''), destination: '',
      amount: '', date: dayjs().format('YYYY-MM-DD'), category: '', notes: '', tags: '', recurring: false,
    },
  })
  const kind = watch('kind')
  const wallet = active.find(w => String(w.id) === watch('wallet'))
  const destination = active.find(w => String(w.id) === watch('destination'))
  const withGoal = kind === 'contribution' || kind === 'release'
  const goals = useData<Goal[]>(withGoal && !initial.goal ? 'goals/' : '')
  const categorised = kind === 'income' || kind === 'expense'
  const options = (kind === 'income' ? income : expenses)
  const submit = handleSubmit(async values => {
    setError(null)
    try {
      const entry = posted || (await save<Transaction>('transactions/', {
        wallet: values.wallet, amount: values.amount, kind, date: values.date,
        destination: kind === 'transfer' ? values.destination : undefined,
        goal: withGoal ? values.goal : undefined,
        category: categorised ? values.category.trim() : '',
        recurring: categorised && values.recurring,
        notes: values.notes, tags: values.tags.split(',').map(tag => tag.trim()).filter(Boolean),
      }, 'POST', key)).id
      setPosted(entry)
      if (kind === 'expense') await receipt.upload(entry)
      close()
    } catch (problem) {
      setError(problem)
    }
  })
  return <Dialog open onClose={isSubmitting ? undefined : close} fullWidth maxWidth="sm">
    <DialogTitle sx={{ overflowWrap: 'anywhere' }}>
      {initial.goal ? names[kind] + ' · ' + initial.goal.name : t('Add transaction', 'הוספת תנועה')}
    </DialogTitle>
    <Box component="form" onSubmit={submit} onChange={() => setKey(crypto.randomUUID())}>
      <DialogContent>
        <Stack gap={2.2}>
          <Typography color="text.secondary" variant="body2">
            {t('This records activity in SaveVault. No real money moves.', 'התנועה תירשם ב־SaveVault בלבד. כסף אמיתי לא יעבור.')}
          </Typography>
          <Notice error={wallets.error || goals.error || error} />
          {posted ? <Alert severity="info">{t('Transaction saved. You can retry the receipt upload.', 'התנועה נשמרה. ניתן לנסות להעלות את הקבלה שוב.')}</Alert>
          : wallets.isLoading ? <Loading />
          : !active.length ? <Button component={Link} to="/wallets" onClick={close}>
            {t('Create a wallet first', 'תחילה יש ליצור ארנק')} {initial.goal?.currency}
          </Button>
          : <>
            {!initial.goal && <Controller control={control} name="kind" render={({ field }) =>
              <Field {...field} label={t('Type', 'סוג')} onChange={event => {
                field.onChange(event)
                setValue('category', '')
                setValue('goal', '')
                setKey(crypto.randomUUID())
              }}>{kinds.map(k => <MenuItem key={k} value={k}>{names[k]}</MenuItem>)}</Field>} />}
            <Controller control={control} name="wallet" render={({ field }) =>
              <Field {...field} required label={t('Wallet', 'ארנק')} error={!!errors.wallet}
                helperText={errors.wallet ? t('Select a wallet', 'יש לבחור ארנק') : null}
                onChange={event => {
                  field.onChange(event)
                  setValue('destination', '')
                  if (!initial.goal) setValue('goal', '')
                }}>
                {active.map(w => <MenuItem key={w.id} value={String(w.id)}>{w.name} · {money(w.balance, w.currency)}</MenuItem>)}
              </Field>} />
            {kind === 'transfer' && <>
              <Controller control={control} name="destination" render={({ field }) =>
                <Field {...field} required label={t('To wallet', 'לארנק')}>
                  {active.filter(w => w !== wallet).map(w => <MenuItem key={w.id} value={String(w.id)}>{w.name} · {w.currency}</MenuItem>)}
                </Field>} />
              {wallet && destination && wallet.currency !== destination.currency &&
                <Alert severity="info">{t('Uses your latest manually recorded rate on or before the transaction date.', 'לפי שער ההמרה הידני האחרון שנשמר עד תאריך התנועה.')} <Link to="/wallets" onClick={close}>{t('Edit rates', 'עדכון שערים')}</Link></Alert>}
            </>}
            {withGoal && !initial.goal && <Controller control={control} name="goal" render={({ field }) =>
              <Field {...field} required label={t('Savings goal', 'יעד חיסכון')}>
                {goals.data?.filter(g => g.role !== 'viewer' && (!wallet || wallet.currency === g.currency) &&
                  (kind === 'release' ? g.personal_amount !== '0.00' : g.status === 'active'))
                  .map(g => <MenuItem key={g.id} value={String(g.id)}>{g.name} · {g.currency}</MenuItem>)}
              </Field>} />}
            <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}>
              <TextField required fullWidth {...register('amount')} label={t('Amount', 'סכום')} placeholder="0.00" error={!!errors.amount}
                helperText={errors.amount && t('Enter a positive amount with up to 2 decimal places.', 'סכום חיובי עם עד שתי ספרות אחרי הנקודה.')}
                slotProps={{ htmlInput: { inputMode: 'decimal', dir: 'ltr' }, input: { endAdornment: <InputAdornment position="end">{wallet?.currency}</InputAdornment> } }} />
              <Controller name="date" control={control} render={({ field }) =>
                <DatePicker disableFuture label={t('Date', 'תאריך')} value={field.value ? dayjs(field.value) : null} format="DD/MM/YYYY"
                  slotProps={{ textField: { required: true, fullWidth: true } }}
                  onChange={date => field.onChange(date?.isValid() ? date.format('YYYY-MM-DD') : '')} />} />
            </Stack>
            {categorised && <Controller control={control} name="category" render={({ field }) =>
              <Autocomplete freeSolo options={options} value={field.value} getOptionLabel={categoryLabel}
                onInputChange={(_, value, reason) => { if (reason !== 'reset') field.onChange(value) }}
                onChange={(_, value) => field.onChange(value || '')}
                renderInput={params => <TextField {...params} required error={!!errors.category}
                  label={kind === 'income' ? t('Income source', 'מקור הכנסה') : t('Category', 'קטגוריה')}
                  helperText={t('Choose one or type a custom name.', 'בחרו מהרשימה או הקלידו שם חדש.')} />} />} />}
            <TextField label={t('Notes', 'הערות')} {...register('notes')} slotProps={{ htmlInput: { maxLength: 500 } }} />
            <TextField label={t('Tags, separated by commas', 'תגיות מופרדות בפסיקים')} {...register('tags')} />
            {categorised && <FormControlLabel control={<Checkbox {...register('recurring')} />} label={t('Mark as recurring', 'סימון כתנועה חוזרת')} />}
            {categorised && watch('recurring') && <Typography variant="caption">
              {t('This flags this record only. To schedule future entries, create a ', 'זהו סימון בלבד. לתזמון תנועות עתידיות צרו ')}<Link to="/rules" onClick={close}>{t('recurring rule', 'כלל חוזר')}</Link>.
            </Typography>}
          </>}
          {kind === 'expense' && !!active.length && receipt.field}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={isSubmitting}>{t('Cancel', 'ביטול')}</Button>
        <Button variant="contained" type="submit" disabled={isSubmitting || !active.length}>
          {posted ? t('Retry upload', 'ניסיון העלאה נוסף') : t('Save transaction', 'שמירת תנועה')}
        </Button>
      </DialogActions>
    </Box>
  </Dialog>
}

function TransactionDetail({ entry, close }: { entry: Transaction; close: () => void }) {
  const t = useT()
  const label = useLabels()
  const { file, field, upload } = useReceipt()
  const [error, setError] = useState<unknown>()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const save = useSave()
  const path = 'transactions/' + entry.id + '/'
  async function run(action: () => Promise<unknown>, dismiss = true) {
    setBusy(true)
    setError(null)
    try {
      await action()
      if (dismiss) close()
    } catch (error) {
      setError(error)
    } finally {
      setBusy(false)
    }
  }
  return <Dialog open onClose={close} maxWidth="xs" fullWidth>
    <DialogTitle>{label[entry.kind]} · {money(entry.amount, entry.currency)}</DialogTitle>
    <DialogContent><Stack gap={2}>
      <Notice error={error} />
      <Typography>{entry.date} · {entry.wallet_name}{entry.destination_name && ' → ' + entry.destination_name}{entry.goal_name && ' · ' + entry.goal_name}</Typography>
      {entry.rate && <Typography>{entry.converted_amount} {entry.destination_currency} · {t('Rate', 'שער')} {entry.rate} ({entry.rate_date})</Typography>}
      {entry.category && <Typography>{entry.category}</Typography>}
      {entry.notes && <Typography sx={{ overflowWrap: 'anywhere' }}>{entry.notes}</Typography>}
      {entry.tags.length > 0 && <Typography>{entry.tags.map(tag => '#' + tag).join(' ')}</Typography>}
      {entry.recurring && <Typography>{t('Recurring', 'חוזרת')}</Typography>}
      {entry.receipt ? <Button startIcon={<Download size={17} />} onClick={() => run(() => download(path + 'receipt/', 'receipt-' + entry.id + '.jpg'), false)}>{t('Receipt', 'קבלה')}</Button>
      : entry.kind === 'expense' && <>{field}{file && <Button disabled={busy} onClick={() => run(() => upload(entry.id))}>{t('Upload', 'העלאה')}</Button>}</>}
      {entry.reversed && <Alert severity="info">{t('Reversed', 'בוטלה')}</Alert>}
      {confirm && <Alert severity="warning">{t('A separate record will undo this transaction. The original remains in your history.', 'תנועה נפרדת תבטל את הפעולה. הרשומה המקורית תישאר בהיסטוריה.')}</Alert>}
    </Stack></DialogContent>
    <DialogActions>
      <Button onClick={close}>{t('Close', 'סגירה')}</Button>
      {!entry.reversed && entry.kind !== 'reversal' && <Button color="error" disabled={busy} startIcon={<RotateCcw size={15} />}
        onClick={() => confirm ? run(() => save(path + 'reverse/', {})) : setConfirm(true)}>
        {confirm ? t('Confirm reversal', 'אישור ביטול') : t('Reverse', 'ביטול תנועה')}
      </Button>}
    </DialogActions>
  </Dialog>
}

export function Entries({ rows }: { rows: Transaction[] }) {
  const t = useT()
  const names = useLabels()
  const category = useCategory()
  const language = usePrefs(state => state.language)
  const [selected, setSelected] = useState<Transaction>()
  return <Box>
    {!rows.length && <Empty>{t('No transactions to show', 'אין תנועות להצגה')}</Empty>}
    {rows.map(entry => {
      const incoming = ['income','deposit','release'].includes(entry.kind)
      const neutral = ['transfer','reversal','contribution'].includes(entry.kind)
      const Icon = categories[entry.category as keyof typeof categories]?.[1] ||
        (entry.kind === 'contribution' ? PiggyBank : neutral ? ArrowLeftRight : incoming ? ArrowDownLeft : ArrowUpRight)
      const color = incoming ? '#00986c' : neutral ? '#6077de' : '#dd7e48'
      return <Box component="button" key={entry.id} onClick={() => setSelected(entry)} sx={{
        cursor: 'pointer', textAlign: 'start', width: '100%', display: 'flex', alignItems: 'center',
        gap: 1.4, color: 'inherit', background: 'none', border: 'none', px: 0, py: 1.5,
        '& + &': { borderTop: 1, borderColor: 'divider' }, '&:hover': { bgcolor: 'action.hover' },
      }}>
        <Box sx={{ display: 'grid', placeItems: 'center', bgcolor: color + '18', color, width: 39, height: 39, flexShrink: 0, borderRadius: '12px' }}><Icon size={19} /></Box>
        <Box flex={1} minWidth={0}>
          <Typography variant="subtitle2" noWrap>{entry.category ? category(entry.category) : names[entry.kind]}{entry.reversed && ' · ' + t('Reversed', 'בוטלה')}</Typography>
          <Typography variant="caption" component="div" color="text.secondary" noWrap>{entry.goal_name || entry.destination_name || entry.wallet_name} · {new Date(entry.date + 'T12:00').toLocaleDateString(language, { day: 'numeric', month: 'short', year: 'numeric' })}</Typography>
        </Box>
        <Typography variant="subtitle2" dir="ltr" sx={{ maxWidth: '46%', overflowWrap: 'anywhere', color: incoming ? 'success.main' : 'text.primary', textDecoration: entry.reversed ? 'line-through' : undefined }}>
          {neutral ? '' : incoming ? '+' : '−'}{money(entry.amount, entry.currency)}
        </Typography>
      </Box>
    })}
    {selected && <TransactionDetail entry={selected} close={() => setSelected(undefined)} />}
  </Box>
}

type Preview = { rows: { date: string; amount: string; category: string; notes?: string }[]; imported: number; duplicates: number }

function ImportExpenses({ close }: { close: () => void }) {
  const t = useT()
  const wallets = useData<Wallet[]>('wallets/')
  const [file, setFile] = useState<File>()
  const [wallet, setWallet] = useState('')
  const [preview, setPreview] = useState<Preview>()
  const [done, setDone] = useState(false)
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const save = useSave()
  async function process() {
    if (!wallet || !file) return
    setBusy(true)
    setError(null)
    const data = new FormData()
    data.append('wallet', wallet)
    data.append('file', file)
    data.append('confirm', String(!!preview))
    try {
      const result = await (preview ? save : api)<Preview>('expenses/import/', data)
      setDone(!!preview)
      setPreview(result)
    } catch (error) {
      setError(error)
    } finally {
      setBusy(false)
    }
  }
  return <Dialog open onClose={close} fullWidth maxWidth="sm">
    <DialogTitle>{t('Import expenses', 'ייבוא הוצאות')}</DialogTitle>
    <DialogContent>
      <Stack spacing={2}>
        <Notice error={wallets.error || error} />
        {done ? <Alert severity="success">{t('Imported', 'יובאו')} {preview?.imported} · {t('Duplicates', 'כפילויות')} {preview?.duplicates}</Alert>
        : <>
          <Typography variant="body2">{t('Upload a UTF-8 CSV with this header', 'יש להעלות CSV בקידוד UTF-8 עם כותרת זו')}</Typography>
          <code dir="ltr">date,amount,category,notes</code>
          <Field label={t('Wallet', 'ארנק')} value={wallet} disabled={busy} onChange={event => { setWallet(event.target.value); setPreview(undefined) }}>
            {wallets.data?.filter(w => w.status === 'active').map(w => <MenuItem key={w.id} value={w.id}>{w.name} · {w.currency}</MenuItem>)}
          </Field>
          <Button variant="outlined" component="label" disabled={busy}>{file?.name || t('Select CSV', 'בחירת CSV')}
            <input hidden type="file" accept=".csv,text/csv" onChange={event => { setFile(event.target.files?.[0]); setPreview(undefined) }} />
          </Button>
          {preview && <Box>
            <Typography variant="subtitle2">{t('Preview', 'תצוגה מקדימה')} · {preview.rows.length} · {t('Duplicates', 'כפילויות')} {preview.duplicates}</Typography>
            {preview.rows.map((row, i) => <Typography key={i} variant="body2" py={1}>{row.date} · {row.category} · {row.amount} · {row.notes}</Typography>)}
          </Box>}
        </>}
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button onClick={close}>{t('Close', 'סגירה')}</Button>
      {!done && <Button variant="contained" disabled={!wallet || !file || busy} onClick={process}>
        {preview ? t('Confirm import', 'אישור ייבוא') : t('Preview', 'תצוגה מקדימה')}
      </Button>}
    </DialogActions>
  </Dialog>
}

export function Transactions() {
  const t = useT()
  const labels = useLabels()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  // Keep free-text searches out of browser history and shared links.
  const [submitted, setSubmitted] = useState('')
  const filters = new URLSearchParams(params)
  filters.delete('search')
  if (submitted) filters.set('search', submitted)
  const [add, setAdd] = useState(false)
  const [upload, setUpload] = useState(false)
  const [error, setError] = useState<unknown>()
  const wallets = useData<Wallet[]>('wallets/')
  const rows = useData<TransactionsPage>('transactions/?' + filters)
  function update(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'page') next.delete('page')
    setParams(next)
  }
  return <>
    <PageTitle title={t('Transactions', 'תנועות')} subtitle={t('All recorded activity across your wallets.', 'כל התנועות שנרשמו בארנקים שלך.')}
      action={<Button variant="contained" startIcon={<Plus size={18} />} onClick={() => setAdd(true)}>{t('Add transaction', 'הוספת תנועה')}</Button>} />
    <Panel>
      <Stack gap={1.5} mb={2.2}>
        <Box component="form" onSubmit={event => { event.preventDefault(); setSubmitted(search.trim()); update('page', '') }} display="flex" gap={1}>
          <TextField fullWidth placeholder={t('Search transactions', 'חיפוש תנועות')} value={search} onChange={event => setSearch(event.target.value)}
            slotProps={{ htmlInput: { 'aria-label': t('Search transactions', 'חיפוש תנועות') }, input: { startAdornment: <InputAdornment position="start"><Search size={17} /></InputAdornment> } }} />
          <Button type="submit" variant="outlined">{t('Search', 'חיפוש')}</Button>
        </Box>
        <Box display="grid" gridTemplateColumns={{ xs: 'repeat(2,minmax(0,1fr))', md: 'repeat(4,minmax(0,1fr))' }} gap={1.4}>
          <Field label={t('Wallet', 'ארנק')} value={wallets.data ? params.get('wallet') || '' : ''} onChange={event => update('wallet', event.target.value)}>
            <MenuItem value="">{t('All wallets', 'כל הארנקים')}</MenuItem>
            {wallets.data?.map(w => <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>)}
          </Field>
          <Field label={t('Type', 'סוג')} value={params.get('kind') || ''} onChange={event => update('kind', event.target.value)}>
            <MenuItem value="">{t('All types', 'כל הסוגים')}</MenuItem>
            {Object.entries(labels).map(([key, value]) => <MenuItem key={key} value={key}>{value}</MenuItem>)}
          </Field>
          {['start','end'].map(key => <TextField key={key} type="date" slotProps={{ inputLabel: { shrink: true } }}
            label={key === 'start' ? t('From', 'מתאריך') : t('To', 'עד תאריך')} value={params.get(key) || ''} onChange={event => update(key, event.target.value)} />)}
        </Box>
        <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
          <Button size="small" onClick={() => setUpload(true)} startIcon={<Upload size={15} />}>{t('Import expenses', 'ייבוא הוצאות')}</Button>
          <Button size="small" onClick={() => download('expenses/export/?' + filters, 'expenses.csv').catch(setError)} startIcon={<Download size={15} />}>{t('Export expenses', 'ייצוא הוצאות')}</Button>
          {(params.size > 0 || !!submitted) && <Chip label={t('Clear filters', 'ניקוי מסננים')} onDelete={() => { setParams({}); setSearch(''); setSubmitted('') }} />}
        </Stack>
      </Stack>
      <Notice error={error || wallets.error || rows.error} />
      {rows.isLoading && <Loading />}
      {rows.data && <>
        <Entries rows={rows.data.results} />
        {rows.data.count > 20 && <Pagination sx={{ mt: 2 }} page={Number(params.get('page') || 1)} count={Math.ceil(rows.data.count / 20)}
          siblingCount={0} onChange={(_, page) => { update('page', String(page)); window.scrollTo(0, 0) }} />}
      </>}
    </Panel>
    {add && <NewTransaction close={() => setAdd(false)} />}
    {upload && <ImportExpenses close={() => setUpload(false)} />}
  </>
}
