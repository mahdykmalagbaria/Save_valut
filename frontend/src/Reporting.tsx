import { useState, type FormEvent } from 'react'
import {
  Alert, Box, Button, Divider, MenuItem, Stack, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, Typography, useTheme,
} from '@mui/material'
import { Bookmark, Check, Download, Printer } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useMutation } from '@tanstack/react-query'
import dayjs from 'dayjs'

import { currencies, download, money, useAuth, useData, usePrefs, useSave, useT } from './api'
import { Empty, Loading, Notice, PageTitle, Panel } from './ui'
import { Field, useCategory } from './Transactions'

type Kind = 'monthly' | 'annual' | 'income' | 'expenses' | 'savings' | 'budget' | 'goals'
type Filters = { kind: Kind; currency: string; start: string; end: string }
type Report = Filters & { columns: string[]; rows: Record<string, string>[] }
type SavedReport = Filters & { id: number }

const dateFormat = 'YYYY-MM-DD'

function useLabels() {
  const t = useT()
  const kinds = {
    monthly: t('Monthly overview', 'סקירה חודשית'),
    annual: t('Annual overview', 'סקירה שנתית'),
    income: t('Income by source', 'הכנסות לפי מקור'),
    expenses: t('Expenses by category', 'הוצאות לפי קטגוריה'),
    savings: t('Savings', 'חסכונות'),
    budget: t('Budget usage', 'ניצול תקציב'),
    goals: t('Goal progress', 'התקדמות ביעדים'),
  }
  const columns: Record<string, string> = {
    month: t('Month', 'חודש'), income: t('Income', 'הכנסות'), expenses: t('Expenses', 'הוצאות'),
    savings: t('Net savings', 'חיסכון נטו'), balance: t('Savings balance', 'יתרת חיסכון'),
    category: t('Category', 'קטגוריה'), source: t('Source', 'מקור'),
    goal: t('Goal', 'יעד'), target: t('Target', 'סכום יעד'), change: t('Change', 'שינוי'),
    saved: t('Saved', 'נחסך'), budget: t('Budget', 'תקציב'), from: t('From', 'מתאריך'),
    to: t('To', 'עד תאריך'), limit: t('Limit', 'מגבלה'), spent: t('Spent', 'הוצאות'),
    remaining: t('Remaining', 'יתרה'),
  }
  return { kinds, columns }
}

function reportPath(filters: Filters) {
  const { kind, currency, start, end } = filters
  return 'reports/?' + new URLSearchParams({ kind, currency, start, end })
}

function Range({ filters }: { filters: Filters }) {
  return <bdi dir="ltr">{filters.start} – {filters.end} · {filters.currency}</bdi>
}

function ReportFilters({ draft, setDraft, apply, analytics }: {
  draft: Filters; setDraft: (next: Filters) => void; apply: (filters: Filters) => void; analytics: boolean
}) {
  const t = useT()
  const { kinds } = useLabels()
  const days = dayjs(draft.end).diff(draft.start, 'day')
  const error = days < 0 || days > 3660

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!error) apply(draft)
  }

  function selectKind(kind: Kind) {
    const next = { ...draft, kind }
    if (kind === 'annual' || kind === 'monthly') {
      next.start = dayjs(draft.end || undefined).startOf(kind === 'annual' ? 'year' : 'month').format(dateFormat)
    }
    setDraft(next)
  }

  return <Panel className="no-print">
    <form onSubmit={submit}>
      <Box sx={{ display: 'grid', gap: 1.75, alignItems: 'center',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))',
          lg: (analytics ? '' : 'minmax(160px, 1.5fr) ') + 'minmax(110px, 0.9fr) repeat(2, minmax(155px, 1fr)) auto' },
      }}>
        {!analytics && <Field label={t('Report type', 'סוג הדוח')} value={draft.kind}
          onChange={e => selectKind(e.target.value as Kind)}>
          {Object.entries(kinds).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
        </Field>}
        <Field label={t('Currency', 'מטבע')} value={draft.currency}
          onChange={e => setDraft({ ...draft, currency: e.target.value })}>
          {currencies.map(code => <MenuItem key={code} value={code}>{code}</MenuItem>)}
        </Field>
        {(['start', 'end'] as const).map(field => <TextField required type="date" key={field}
          value={draft[field]} onChange={e => setDraft({ ...draft, [field]: e.target.value })}
          label={field === 'start' ? t('Start date', 'תאריך התחלה') : t('End date', 'תאריך סיום')}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: '1900-01-01', max: '9998-12-31' } }} />)}
        <Button type="submit" variant="contained">{analytics ? t('Apply', 'החלה') : t('Preview', 'תצוגה מקדימה')}</Button>
      </Box>
      {error && <Alert sx={{ mt: 2 }} severity="error">
        {t('Choose dates in order, up to ten years apart.', 'בחרו תאריכים לפי הסדר בטווח של עד עשר שנים.')}
      </Alert>}
    </form>
  </Panel>
}

function Results({ report }: { report: Report }) {
  const t = useT()
  const category = useCategory()
  const { columns, kinds } = useLabels()
  function cell(key: string, value: string) {
    if (key === 'source' || key === 'category') return <bdi>{category(value)}</bdi>
    if (key === 'budget' || key === 'goal') return <bdi>{value}</bdi>
    return <bdi dir="ltr">{['month', 'from', 'to'].includes(key) ? value : money(value, report.currency)}</bdi>
  }
  return <Panel>
    <Typography variant="h2">{kinds[report.kind]}</Typography>
    <Typography color="text.secondary" variant="body2" mt={0.75}><Range filters={report} /></Typography>
    {report.kind === 'goals' && <Typography color="text.secondary" variant="body2" mt={1}>
      {t('Only your own savings in goals you created are shown.', 'מוצג החיסכון האישי שלכם ביעדים שיצרתם בלבד.')}
    </Typography>}
    {report.kind === 'budget' && <Typography color="text.secondary" variant="body2" mt={1}>
      {t('Limits cover the full budget period. Spending covers the selected dates.', 'המגבלה חלה על כל תקופת התקציב. ההוצאות מוצגות לתאריכים שנבחרו.')}
    </Typography>}
    {!report.rows.length ? <Empty>{t('No matching records.', 'לא נמצאו רשומות מתאימות.')}</Empty> :
      <TableContainer sx={{ mt: 2, maxHeight: 475, '@media print': { maxHeight: 'none', overflow: 'visible' } }}
        tabIndex={0} role="region" aria-label={kinds[report.kind]}>
        <Table stickyHeader size="small" aria-label={kinds[report.kind]}>
          <TableHead>
            <TableRow>{report.columns.map(key => <TableCell key={key} scope="col"
              sx={{ color: 'text.secondary', bgcolor: 'background.default', fontWeight: 700 }}>
              {columns[key]}
            </TableCell>)}</TableRow>
          </TableHead>
          <TableBody>
            {report.rows.map((row, i) => <TableRow hover key={i}>
              {report.columns.map(key => <TableCell key={key} sx={{ py: 1.5, overflowWrap: 'anywhere', minWidth: 105 }}>
                {cell(key, row[key])}
              </TableCell>)}
            </TableRow>)}
          </TableBody>
        </Table>
      </TableContainer>}
  </Panel>
}

const series = [
  { key: 'income', color: '#10b981' },
  { key: 'expenses', color: '#fd9469' },
  { key: 'savings', color: '#5576ed' },
]

// Sum signed API decimals in cents. Only chart coordinates use floating point.
function total(report: Report, key: string) {
  const cents = report.rows.reduce((sum, row) => sum + BigInt(row[key].replace('.', '')), 0n)
  const digits = String(cents < 0n ? -cents : cents).padStart(3, '0')
  return (cents < 0n ? '-' : '') + digits.slice(0, -2) + '.' + digits.slice(-2)
}

function Trends({ report }: { report: Report }) {
  const { columns } = useLabels()
  const t = useT()
  const language = usePrefs(state => state.language)
  const theme = useTheme()
  const compact = new Intl.NumberFormat(language, { notation: 'compact', maximumFractionDigits: 1 })
  const axis = { axisLine: false, tickLine: false, tick: { fill: theme.palette.text.secondary, fontSize: 12 } }
  const data = report.rows.map(row => ({
    month: row.month, income: Number(row.income), expenses: Number(row.expenses), savings: Number(row.savings), row,
  }))
  return <Panel>
    <Typography variant="h2">{t('Activity by month', 'פעילות לפי חודש')}</Typography>
    <Typography color="text.secondary" variant="body2" mt={0.75}><Range filters={report} /></Typography>
    <Stack direction="row" flexWrap="wrap" gap={3} my={2.5}>
      {series.map(({ key, color }) => <Box key={key} minWidth={0}>
        <Stack direction="row" alignItems="center" gap={0.8}>
          <Box bgcolor={color} width={10} height={10} borderRadius="50%" />
          <Typography color="text.secondary" variant="body2">{columns[key]}</Typography>
        </Stack>
        <Typography variant="h5" sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>
          <bdi dir="ltr">{money(total(report, key), report.currency)}</bdi>
        </Typography>
      </Box>)}
    </Stack>
    <Box height={250} dir="ltr" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ right: 12, top: 8 }} accessibilityLayer={false}>
          <CartesianGrid strokeDasharray="4 4" vertical={false} stroke={theme.palette.divider} />
          <XAxis {...axis} dataKey="month" minTickGap={20} />
          <YAxis {...axis} tickFormatter={value => compact.format(value)} />
          <Tooltip cursor={{ fill: theme.palette.action.hover }}
            contentStyle={{ borderRadius: 10, background: theme.palette.background.paper, borderColor: theme.palette.divider }}
            labelStyle={{ color: theme.palette.text.primary }}
            formatter={(_, name, item) => [money(item.payload.row[String(item.dataKey)], report.currency), name]} />
          {series.map(({ key, color }) => <Bar key={key} dataKey={key} fill={color} name={columns[key]}
            radius={[4, 4, 0, 0]} maxBarSize={34} isAnimationActive={false} />)}
        </BarChart>
      </ResponsiveContainer>
    </Box>
  </Panel>
}

function ReportActions({ report, saved }: { report: Report; saved: boolean }) {
  const t = useT()
  const language = usePrefs(state => state.language)
  const save = useSave()
  const { start, end, kind, currency } = report
  const bookmark = useMutation({ mutationFn: () => save('reports/history/', { start, end, kind, currency }) })
  const file = useMutation({
    mutationFn: (format: 'csv' | 'pdf') => {
      const path = reportPath(report) + '&export=' + format + (format === 'pdf' ? '&language=' + language : '')
      return download(path, 'savevault-' + kind + '.' + format)
    },
  })
  return <Box className="no-print">
    <Stack direction="row" flexWrap="wrap" gap={1}>
      <Button variant="outlined" startIcon={saved ? <Check size={17} /> : <Bookmark size={17} />}
        loading={bookmark.isPending} disabled={saved} onClick={() => bookmark.mutate()}>
        {saved ? t('Saved', 'נשמר') : t('Save filters', 'שמירת מסננים')}
      </Button>
      {(['pdf', 'csv'] as const).map(format => <Button variant="outlined" key={format}
        startIcon={<Download size={17} />} onClick={() => file.mutate(format)} disabled={file.isPending}>
        {format.toUpperCase()}
      </Button>)}
      <Button startIcon={<Printer size={17} />} onClick={() => window.print()}>{t('Print', 'הדפסה')}</Button>
    </Stack>
    <Notice error={bookmark.error || file.error} />
  </Box>
}

function Reporting({ analytics }: { analytics: boolean }) {
  const t = useT()
  const { kinds } = useLabels()
  const currency = useAuth(state => state.user)!.currency
  const [filters, setFilters] = useState<Filters>(() => ({
    kind: 'monthly', currency, start: dayjs().subtract(analytics ? 5 : 0, 'month').startOf('month').format(dateFormat),
    end: dayjs().format(dateFormat),
  }))
  const [draft, setDraft] = useState(filters)
  const path = reportPath(filters)
  const { data, isLoading, error } = useData<Report>(path)
  const history = useData<SavedReport[]>(analytics ? '' : 'reports/history/')
  const saved = history.data?.some(row => reportPath(row) === path) ?? false

  return <>
    <PageTitle title={analytics ? t('Analytics', 'ניתוח נתונים') : t('Reports', 'דוחות')}
      subtitle={analytics
        ? t('Compare income, spending and changes in savings in one currency.', 'השוואת הכנסות, הוצאות ושינויים בחיסכון במטבע אחד.')
        : t('Preview your records and download a PDF or CSV.', 'תצוגה מקדימה של הרשומות והורדה כקובץ PDF או CSV.')} />
    <Stack gap={2.25}>
      <ReportFilters draft={draft} setDraft={setDraft} apply={setFilters} analytics={analytics} />
      <Notice error={error} />
      {isLoading && <Loading />}
      {data && <>
        {analytics ? <Trends report={data} /> : <ReportActions key={path} report={data} saved={saved} />}
        <Results report={data} />
      </>}
      {!analytics && <Panel className="no-print">
        <Typography variant="h2">{t('Saved filters', 'מסננים שמורים')}</Typography>
        <Typography variant="body2" color="text.secondary" mt={0.75}>
          {t('Reopen a report with the latest records. Up to 30 are shown.', 'פתיחה מחדש לפי הנתונים העדכניים. מוצגים עד 30 דוחות.')}
        </Typography>
        <Notice error={history.error} />
        {history.isLoading && <Loading />}
        {history.data?.length === 0 && <Empty>{t('Save filters to reuse them here.', 'שמרו מסננים לשימוש חוזר כאן.')}</Empty>}
        <Stack divider={<Divider />} mt={1} role="list">
          {history.data?.map(row => <Stack key={row.id} role="listitem" direction="row" alignItems="center" justifyContent="space-between"
            flexWrap="wrap" gap={1} py={1.5}>
            <Box>
              <Typography variant="subtitle2">{kinds[row.kind]}</Typography>
              <Typography color="text.secondary" variant="body2"><Range filters={row} /></Typography>
            </Box>
            <Button variant="outlined" onClick={() => {
              setDraft(row)
              setFilters(row)
              window.scrollTo(0, 0)
            }}>{t('Open', 'פתיחה')}</Button>
          </Stack>)}
        </Stack>
      </Panel>}
    </Stack>
  </>
}

export function Analytics() {
  return <Reporting analytics />
}

export function Reports() {
  return <Reporting analytics={false} />
}
