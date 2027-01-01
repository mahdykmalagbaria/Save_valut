import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Box, Button, IconButton, MenuItem, Stack, TextField, Typography, useMediaQuery, useTheme,
} from '@mui/material'
import {
  ArrowDownLeft, ArrowUpRight, Bike, CalendarDays, Car, Eye, EyeOff, GraduationCap, House, Laptop,
  Percent, PiggyBank, Plane, Plus, Shield, Target, Wallet,
} from 'lucide-react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer,
  Tooltip as ChartTooltip, XAxis, YAxis,
} from 'recharts'
import { currencies, money, symbols, useAuth, useData, usePrefs, useT } from './api'
import { Empty, Loading, Notice, PageTitle, Panel, Progress, ViewAll } from './ui'
import { Entries, NewTransaction, useCategory, type Goal, type TransactionsPage } from './Transactions'

interface Monthly {
  month: string
  income: string
  expenses: string
  savings: string
  balance: string
}
type Summary = {
  currency: string
  total_balance: string
  total_savings: string
  available_balance: string
  monthly_income: string
  monthly_expenses: string
  monthly_savings: string
  savings_rate: string
  active_goals: number
  completed_goals: number
  monthly: Monthly[]
  categories: { name: string; amount: string }[]
  budgets: { id: number; name: string; limit: string; spent: string; percentage: string }[]
  upcoming_bills: { name: string; amount: string; date: string }[]
}

const green = '#10b981'
const blue = '#5576ed'
const purple = '#8b69dc'
const orange = '#fd9469'
const colors = [green, blue, orange, purple, '#e9bd50', '#3faccc']
const goalIcons = { Bike, Car, House, Plane, Laptop, Shield, GraduationCap, Target }
const grid = { display: 'grid', gap: { xs: 1.7, sm: 2.35 }, minWidth: 0 }
const chartGrid = { ...grid, gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1.42fr) minmax(0,1fr)' } }
const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }

function Balance({ summary }: { summary: Summary }) {
  const t = useT()
  const [hidden, setHidden] = useState(false)
  const display = (amount: string) => <bdi dir="ltr">{hidden ? '••••••' : money(amount, summary.currency)}</bdi>
  return <Box sx={{
    position: 'relative', borderRadius: '19px', overflow: 'hidden', minHeight: { xs: 208, sm: 224 },
    display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 3.5, minWidth: 0,
    p: { xs: 2.5, sm: 3 }, color: '#fff', isolation: 'isolate',
    background: 'radial-gradient(ellipse at 105% 8%, #157967 0%, transparent 55%), linear-gradient(125deg,#0f2639 20%,#0d3d48 78%,#095850)',
    '&:before, &:after': {
      content: '""', zIndex: -2, position: 'absolute', borderRadius: '50%',
      width: '75%', aspectRatio: '1', right: '-14%', bottom: '-56%',
      border: '1px solid #8effcc1f', boxShadow: '0 0 0 28px #8effcc08, 0 0 0 60px #8effcc08, 0 0 0 96px #8effcc06',
    },
    '&:after': { right: '-38%', bottom: '-70%', width: '88%' },
  }}>
    <Box component="img" alt="" src="/piggy.svg" sx={{
      position: 'absolute', width: '42%', maxHeight: '83%', right: '1%', top: '5%', zIndex: -1,
      objectFit: 'contain', transform: 'rotate(-4deg)',
    }} />
    <Box>
      <Stack direction="row" alignItems="center" gap={1.25} mb={0.5}>
        <Typography variant="body2" sx={{ color: '#e2f3ee', fontWeight: 650 }}>{t('Total balance', 'יתרה כוללת')}</Typography>
        <IconButton aria-label={hidden ? t('Show balance','הצגת יתרה') : t('Hide balance','הסתרת יתרה')}
          size="small" sx={{ color: '#bfdcd8' }} onClick={() => setHidden(!hidden)}>
          {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
        </IconButton>
      </Stack>
      <Typography sx={{
        fontWeight: 800, fontSize: { xs: 'clamp(1.45rem,7.5vw,2.2rem)', sm: 'clamp(1.85rem,2.65vw,2.6rem)' },
        letterSpacing: '-0.045em', lineHeight: 1.25, overflowWrap: 'anywhere', maxWidth: '61%',
      }}>{display(summary.total_balance)}</Typography>
    </Box>
    <Stack direction="row" gap={{ xs: 2, sm: 2.8 }}>
      {([
        [Wallet, t('Available', 'זמין'), summary.available_balance],
        [PiggyBank, t('Total savings', 'סך החיסכון'), summary.total_savings],
      ] as const).map(([Icon, label, value], index) =>
        <Box key={label} minWidth={0} sx={index ? { pl: { xs: 2, sm: 2.8 }, borderLeft: '1px solid #ffffff36' } : {}}>
          <Stack direction="row" alignItems="center" gap={0.75} mb={0.35}>
            <Icon size={15} color="#72e8bd" /><Typography variant="caption" color="#c8dddf">{label}</Typography>
          </Stack>
          <Typography sx={{ fontWeight: 750, letterSpacing: '-0.02em', fontSize: { xs: 15, sm: 17 }, overflowWrap: 'anywhere' }}>{display(value)}</Typography>
        </Box>)}
    </Stack>
  </Box>
}

function Metrics({ summary }: { summary: Summary }) {
  const t = useT()
  const metrics = [
    { key: 'income', name: t('Monthly income', 'הכנסה חודשית'), amount: summary.monthly_income, icon: ArrowDownLeft, color: green },
    { key: 'expenses', name: t('Monthly expenses', 'הוצאות חודשיות'), amount: summary.monthly_expenses, icon: ArrowUpRight, color: orange },
    { key: 'savings', name: t('Monthly savings', 'חיסכון חודשי'), amount: summary.monthly_savings, icon: PiggyBank, color: blue },
    { key: 'rate', name: t('Savings rate', 'שיעור חיסכון'), amount: summary.savings_rate, icon: Percent, color: purple },
  ] as const
  return <Box sx={{ ...grid, gap: { xs: 1.35, sm: 1.9 }, gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
    {metrics.map(({ key, amount, icon: Icon, color, name }) => {
      const isRate = key === 'rate'
      return <Panel key={key} sx={{ px: { xs: 1.7, sm: 2.2 }, py: 2, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 1.2 }}>
        <Stack direction="row" gap={1} alignItems="center">
          <Box sx={{ display: 'grid', placeItems: 'center', borderRadius: '10px', color, bgcolor: color + '1a', width: 32, height: 32, flexShrink: 0 }}>
            <Icon size={18} strokeWidth={2.35} />
          </Box>
          <Typography color="text.secondary" sx={{ fontWeight: 650, fontSize: { xs: 12, sm: 13 } }}>{name}</Typography>
        </Stack>
        <Box sx={row}>
          <Typography sx={{ fontSize: { xs: 18, sm: 22 }, fontWeight: 800, letterSpacing: '-0.035em', overflowWrap: 'anywhere' }}>
            <bdi dir="ltr">{isRate ? amount.replace(/\.00$/, '') + '%' : money(amount, summary.currency)}</bdi>
          </Typography>
          {isRate ? <Box sx={{ width: 56, height: 6, display: { xs: 'none', sm: 'block' } }}>
            <Progress value={amount} color={color} label={name} />
          </Box> : <Box dir="ltr" aria-hidden sx={{ width: '29%', height: 28, display: { xs: 'none', sm: 'block' }, flexShrink: 0 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={summary.monthly} margin={{ left: 1, right: 1, top: 3, bottom: 0 }}>
                <defs><linearGradient id={key} x1={0} x2={0} y1={0} y2={1}>
                  <stop offset="0%" stopColor={color} stopOpacity={0.26} /><stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient></defs>
                <Area type="monotone" dataKey={(m: Monthly) => Number(m[key])} stroke={color} strokeWidth={2}
                  fill={'url(#' + key + ')'} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </Box>}
        </Box>
      </Panel>
    })}
  </Box>
}

function Overview({ summary }: { summary: Summary }) {
  const { currency, monthly } = summary
  const t = useT()
  const theme = useTheme()
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [growth, setGrowth] = useState(false)
  const language = usePrefs(state => state.language)
  const income = t('Income', 'הכנסות')
  const expenses = t('Expenses', 'הוצאות')
  const savings = t('Savings', 'חסכונות')
  const legend = growth ? [[savings, green]] : [[income, green], [expenses, blue]]
  const data = monthly.map(m => ({
    month: new Date(m.month + '-01T12:00').toLocaleDateString(language, { month: 'short' }),
    income: Number(m.income), expenses: Number(m.expenses), balance: Number(m.balance), original: m,
  }))
  const compact = new Intl.NumberFormat(language, { notation: 'compact', maximumFractionDigits: 1 })
  const axis = {
    axisLine: false, tickLine: false, tick: { fill: theme.palette.text.secondary, fontSize: 12, fontWeight: 550 },
  }
  const elements = <>
    <CartesianGrid strokeDasharray="4 4" vertical={false} stroke={theme.palette.divider} />
    <XAxis {...axis} dataKey="month" dy={9} />
    <YAxis {...axis} width={52} tickFormatter={value => symbols[currency] + compact.format(value)} />
    <ChartTooltip cursor={{ fill: theme.palette.action.hover }}
      contentStyle={{ borderRadius: 10, fontSize: 13, background: theme.palette.background.paper, borderColor: theme.palette.divider }}
      labelStyle={{ color: theme.palette.text.primary }}
      formatter={(_, name, item) => [money(item.payload.original[String(item.dataKey)], currency), name]} />
  </>
  const chartProps = { data, margin: { left: -1, top: 12, right: 10, bottom: 6 } }
  const populated = monthly.some(m => (growth ? [m.balance] : [m.income, m.expenses]).some(value => value !== '0.00'))
  return <Panel>
    <Box sx={{ ...row, flexWrap: 'wrap' }}>
      <Typography variant="h3">{t('Financial overview', 'סקירה פיננסית')}</Typography>
      <TextField select size="small" value={growth ? 'savings' : 'flow'} onChange={event => setGrowth(event.target.value === 'savings')}
        slotProps={{ select: { inputProps: { 'aria-label': t('Chart type', 'סוג התרשים') } } }}
        sx={{ '& .MuiSelect-select': { py: 0.9, fontSize: 12, fontWeight: 650 } }}>
        <MenuItem value="flow">{t('Income vs expenses', 'הכנסות מול הוצאות')}</MenuItem>
        <MenuItem value="savings">{t('Savings growth', 'צמיחת החיסכון')}</MenuItem>
      </TextField>
    </Box>
    <Stack direction="row" gap={2.5} mt={1.5} mb={2.3}>
      {legend.map(([name,color]) => <Stack key={name} direction="row" alignItems="center" gap={0.8}>
        <Box width={9} height={9} borderRadius="50%" bgcolor={color} /><Typography color="text.secondary" variant="caption">{name}</Typography>
      </Stack>)}
    </Stack>
    {populated ? <Box dir="ltr" height={216}>
      <ResponsiveContainer width="100%" height="100%">
        {growth ? <AreaChart {...chartProps}>
          {elements}
          <Area type="monotone" dataKey="balance" name={savings} stroke={green} strokeWidth={3} fill={green} fillOpacity={0.12}
            isAnimationActive={!reducedMotion} animationDuration={650} />
        </AreaChart> : <BarChart {...chartProps} barGap={5} barCategoryGap="21%">
          {elements}
          <Bar dataKey="income" name={income} fill={green} radius={[6,6,1,1]} maxBarSize={26} isAnimationActive={!reducedMotion} animationDuration={650} />
          <Bar dataKey="expenses" name={expenses} fill={blue} radius={[6,6,1,1]} maxBarSize={26} isAnimationActive={!reducedMotion} animationDuration={650} />
        </BarChart>}
      </ResponsiveContainer>
    </Box> : <Empty>{t('Your last six months of activity will appear here.', 'כאן יוצגו נתוני ששת החודשים האחרונים.')}</Empty>}
  </Panel>
}

function GoalsPanel({ summary }: { summary: Summary }) {
  const t = useT()
  const { data, error, isLoading } = useData<Goal[]>('goals/')
  const active = data?.filter(g => g.status === 'active' && g.currency === summary.currency).slice(0, 3)
  return <Panel>
    <Box sx={row}>
      <Typography variant="h3">{t('Savings goals', 'יעדי חיסכון')}</Typography><ViewAll to="/goals" />
    </Box>
    <Typography variant="caption" color="text.secondary">
      {summary.active_goals} {t('active', 'פעילים')} · {summary.completed_goals} {t('completed', 'הושלמו')}
    </Typography>
    <Notice error={error} />
    {isLoading && <Loading />}
    {!isLoading && !active?.length && <Empty><Link to="/goals">{t('Create your first savings goal', 'יצירת יעד החיסכון הראשון')}</Link></Empty>}
    <Stack gap={2.65} mt={2.8}>
      {active?.map(goal => {
        const Icon = goalIcons[goal.icon as keyof typeof goalIcons] || Target
        return <Stack key={goal.id} direction="row" alignItems="center" gap={1.6}>
          <Box sx={{ width: 45, height: 45, borderRadius: '14px', display: 'grid', placeItems: 'center', flexShrink: 0, bgcolor: goal.color + '1a', color: goal.color }}>
            <Icon size={23} />
          </Box>
          <Box flex={1} minWidth={0}>
            <Box sx={row} mb={0.85}>
              <Typography variant="subtitle2" noWrap title={goal.name}>{goal.name}</Typography>
              <Typography variant="caption" fontWeight={750}>{String(goal.progress).replace(/\.0+$/, '')}%</Typography>
            </Box>
            <Progress value={goal.progress} color={goal.color} label={goal.name} />
            <Typography variant="caption" component="div" color="text.secondary" mt={0.6} noWrap>
              <Box component="span" color="text.primary" fontWeight={700}><bdi dir="ltr">{money(goal.current_amount, goal.currency).replace(/\.00$/, '')}</bdi></Box>
              {' / '}<bdi dir="ltr">{money(goal.target_amount, goal.currency).replace(/\.00$/, '')}</bdi>
            </Typography>
          </Box>
        </Stack>
      })}
    </Stack>
  </Panel>
}

function Categories({ summary }: { summary: Summary }) {
  const t = useT()
  const category = useCategory()
  const data = summary.categories.map(c => ({ ...c, name: category(c.name), value: Number(c.amount) }))
  return <Panel>
    <Typography variant="h3" mb={1}>{t('Expense categories', 'הוצאות לפי קטגוריה')}</Typography>
    {data.length ? <>
      <Box dir="ltr" position="relative" height={175}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={57} outerRadius={76} paddingAngle={3} cornerRadius={4} stroke="none" isAnimationActive={false}>
              {data.map((row, i) => <Cell key={row.name} fill={colors[i % colors.length]} />)}
            </Pie>
            <ChartTooltip formatter={(_, name, item) => [money(item.payload.amount, summary.currency), name]} />
          </PieChart>
        </ResponsiveContainer>
      </Box>
      <Stack spacing={1.15}>
        {data.map((c, i) => <Box key={c.name} sx={row}>
          <Box bgcolor={colors[i % colors.length]} borderRadius="50%" width={10} height={10} flexShrink={0} />
          <Typography variant="body2" flex={1} noWrap>{c.name}</Typography>
          <Typography variant="subtitle2"><bdi dir="ltr">{money(c.amount, summary.currency)}</bdi></Typography>
        </Box>)}
      </Stack>
    </> : <Empty>{t('No expenses this month', 'אין הוצאות החודש')}</Empty>}
  </Panel>
}

function Activity() {
  const t = useT()
  const { data, error, isLoading } = useData<TransactionsPage>('transactions/')
  return <Panel>
    <Box sx={row} mb={1.5}>
      <Typography variant="h3">{t('Recent transactions', 'תנועות אחרונות')}</Typography><ViewAll to="/transactions" />
    </Box>
    <Notice error={error} />
    {isLoading ? <Loading /> : <Entries rows={data?.results.slice(0, 5) || []} />}
  </Panel>
}

function BudgetsAndBills({ summary }: { summary: Summary }) {
  const t = useT()
  return <>
    <Panel>
      <Box sx={row} mb={2}>
        <Typography variant="h3">{t('Monthly budgets', 'תקציבים חודשיים')}</Typography><ViewAll to="/budgets" />
      </Box>
      {!summary.budgets.length && <Empty>{t('No monthly budgets yet', 'טרם הוגדרו תקציבים חודשיים')}</Empty>}
      {summary.budgets.map(budget => <Box key={budget.id} mb={2}>
        <Box sx={{ ...row, flexWrap: 'wrap' }} mb={1}>
          <Typography variant="subtitle2">{budget.name}</Typography>
          <Typography variant="caption"><bdi dir="ltr">{money(budget.spent, summary.currency)} / {money(budget.limit, summary.currency)}</bdi></Typography>
        </Box>
        <Progress label={budget.name} value={budget.percentage} color={Number(budget.percentage) >= 100 ? 'error.main' : green} />
      </Box>)}
    </Panel>
    <Panel>
      <Box sx={row} mb={2}>
        <Typography variant="h3">{t('Upcoming bills', 'חשבונות קרובים')}</Typography><ViewAll to="/rules" />
      </Box>
      {!summary.upcoming_bills.length && <Empty>{t('No scheduled bills', 'אין חשבונות מתוזמנים')}</Empty>}
      {summary.upcoming_bills.map((bill, i) => <Box key={i} sx={row} mb={1.5}>
        <CalendarDays size={19} color={blue} />
        <Box flex={1}><Typography variant="subtitle2">{bill.name}</Typography><Typography color="text.secondary" variant="caption">{bill.date}</Typography></Box>
        <Typography variant="subtitle2"><bdi dir="ltr">{money(bill.amount, summary.currency)}</bdi></Typography>
      </Box>)}
    </Panel>
  </>
}

export function Dashboard() {
  const t = useT()
  const user = useAuth(state => state.user)!
  const [currency, setCurrency] = useState(user.currency)
  const [adding, setAdding] = useState(false)
  const { data, error, isLoading } = useData<Summary>('dashboard/?currency=' + currency)
  const date = new Date().toLocaleDateString(usePrefs(state => state.language), { month: 'long', year: 'numeric' })
  return <>
    <PageTitle title={t('Dashboard', 'לוח בקרה')}
      subtitle={t('Welcome back', 'ברוכים השבים') + (user.first_name ? ', ' + user.first_name : '') + '  ·  ' + date}
      action={<Stack direction="row" gap={1.25}>
        <TextField select size="small" value={currency} onChange={event => setCurrency(event.target.value)}
          slotProps={{ select: { inputProps: { 'aria-label': t('Dashboard currency', 'מטבע בלוח הבקרה') } } }}
          sx={{ bgcolor: 'background.paper', borderRadius: 1 }}>
          {currencies.map(c => <MenuItem value={c} key={c}><bdi dir="ltr">{symbols[c]} {c}</bdi></MenuItem>)}
        </TextField>
        <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => setAdding(true)}>{t('Add transaction', 'הוספת תנועה')}</Button>
      </Stack>} />
    <Notice error={error} />
    {isLoading && <Loading />}
    {data && <Box sx={grid}>
      <Box sx={{ ...grid, gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,0.88fr) minmax(0,1fr)' } }}>
        <Balance summary={data} />
        <Metrics summary={data} />
      </Box>
      <Box sx={chartGrid}>
        <Overview summary={data} />
        <GoalsPanel summary={data} />
        <Activity />
        <Categories summary={data} />
        <BudgetsAndBills summary={data} />
      </Box>
    </Box>}
    {adding && <NewTransaction close={() => setAdding(false)} />}
  </>
}
