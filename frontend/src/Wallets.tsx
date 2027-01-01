import { useState } from 'react'
import { Link } from 'react-router-dom'
import dayjs from 'dayjs'
import {
  Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControlLabel,
  IconButton, MenuItem, Stack, TextField, Tooltip, Typography,
} from '@mui/material'
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, CircleDollarSign, Coins,
  CreditCard, Landmark, Pencil, PiggyBank, Plus, Shield, Wallet as WalletIcon,
} from 'lucide-react'
import { currencies, money, useAuth, useData, usePrefs, useSave, useT } from './api'
import { Empty, Loading, Notice, PageTitle, Panel } from './ui'
import { Field, NewTransaction, type EntryPreset, type Wallet } from './Transactions'

type Rate = { id: number; source: string; target: string; rate: string; date: string }
const icons = { Wallet: WalletIcon, Landmark, PiggyBank, CreditCard, Shield, Coins, Banknote }

function useWalletTypes() {
  const t = useT()
  return {
    cash: t('Cash', 'מזומן'), main: t('Main wallet', 'ארנק ראשי'),
    bank: t('Bank account tracker', 'מעקב חשבון בנק'), savings: t('Savings', 'חיסכון'),
    emergency: t('Emergency', 'חירום'), custom: t('Custom', 'מותאם אישית'),
  }
}

function WalletEditor({ wallet, close }: { wallet?: Wallet; close: () => void }) {
  const t = useT()
  const types = useWalletTypes()
  const save = useSave()
  const user = useAuth(state => state.user)!
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const [icon, setIcon] = useState(wallet?.icon || 'Wallet')
  return <Dialog open maxWidth="xs" fullWidth onClose={close}>
    <Box component="form" onSubmit={async event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      setBusy(true)
      try {
        await save(wallet ? 'wallets/' + wallet.id + '/' : 'wallets/', {
          ...Object.fromEntries(data), allow_negative: data.has('allow_negative'), icon,
        }, wallet ? 'PATCH' : 'POST')
        close()
      } catch (error) { setError(error) }
      finally { setBusy(false) }
    }}>
      <DialogTitle>{wallet ? t('Edit wallet', 'עריכת ארנק') : t('New wallet', 'ארנק חדש')}</DialogTitle>
      <DialogContent>
        <Stack gap={2.3}>
          <Notice error={error} />
          <TextField name="name" label={t('Wallet name', 'שם הארנק')} defaultValue={wallet?.name} required autoFocus slotProps={{ htmlInput: { maxLength: 80 } }} />
          <Field name="kind" label={t('Type', 'סוג')} defaultValue={wallet?.kind || 'main'}>
            {Object.entries(types).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
          </Field>
          <Stack direction="row" gap={2}>
            <Field name="currency" disabled={!!wallet} label={t('Currency', 'מטבע')} defaultValue={wallet?.currency || user.currency}>
              {currencies.map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}
            </Field>
            <TextField fullWidth name="color" type="color" label={t('Color', 'צבע')} defaultValue={wallet?.color || '#07956e'} />
          </Stack>
          <Stack direction="row" flexWrap="wrap" gap={0.5} aria-label={t('Icon','סמל')} role="group">
            {Object.entries(icons).map(([name, Icon]) => <IconButton key={name} aria-label={name}
              aria-pressed={icon === name} onClick={() => setIcon(name)}
              sx={name === icon ? { color: 'primary.main', bgcolor: 'action.selected' } : {}}>
              <Icon size={20} />
            </IconButton>)}
          </Stack>
          {wallet && <Field name="status" label={t('Status', 'סטטוס')} defaultValue={wallet.status}>
            <MenuItem value="active">{t('Active', 'פעיל')}</MenuItem>
            <MenuItem value="archived">{t('Archived', 'בארכיון')}</MenuItem>
          </Field>}
          <FormControlLabel control={<Checkbox name="allow_negative" defaultChecked={wallet?.allow_negative} />}
            label={t('Allow a negative balance', 'אפשר יתרה שלילית')} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t('Cancel', 'ביטול')}</Button>
        <Button type="submit" variant="contained" disabled={busy}>{t('Save wallet', 'שמירת ארנק')}</Button>
      </DialogActions>
    </Box>
  </Dialog>
}

function ExchangeRates() {
  const t = useT()
  const { data, error } = useData<Rate[]>('rates/')
  const save = useSave()
  const [problem, setProblem] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const user = useAuth(state => state.user)!
  return <Panel>
    <Stack direction="row" alignItems="center" gap={1} mb={0.7}>
      <CircleDollarSign size={20} /><Typography variant="h3">{t('Exchange rates', 'שערי חליפין')}</Typography>
    </Stack>
    <Typography variant="body2" color="text.secondary" mb={2.5}>
      {t('Enter the value of one source unit. Transfers use your manual rates, never live quotes.', 'הזינו שווי יחידה אחת במטבע המקור. בהעברה ייעשה שימוש בשערים ידניים בלבד.')}
    </Typography>
    <Notice error={problem || error} />
    <Box component="form" sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr 1fr', md: '1fr 1fr 1.3fr 1.4fr auto' } }}
      onSubmit={async event => {
        event.preventDefault()
        setBusy(true)
        setProblem(null)
        const form = event.currentTarget
        try {
          await save('rates/', Object.fromEntries(new FormData(form)))
          form.reset()
        } catch (error) { setProblem(error) }
        finally { setBusy(false) }
      }}>
      {['source','target'].map(field => <Field name={field} key={field} label={field === 'source' ? t('From','ממקור') : t('To','ליעד')}
        defaultValue={field === 'source' ? user.currency : user.currency === 'USD' ? 'ILS' : 'USD'}>
        {currencies.map(c => <MenuItem value={c} key={c}>{c}</MenuItem>)}
      </Field>)}
      <TextField required name="rate" label={t('Rate', 'שער')} slotProps={{ htmlInput: { inputMode: 'decimal', dir: 'ltr' } }} />
      <TextField required name="date" label={t('Date', 'תאריך')} type="date" defaultValue={dayjs().format('YYYY-MM-DD')} />
      <Button type="submit" disabled={busy} variant="outlined">{t('Add rate', 'הוספת שער')}</Button>
    </Box>
    <Stack gap={1} mt={2} maxHeight={235} overflow="auto">
      {data?.map(r => <Stack key={r.id} direction="row" alignItems="center" justifyContent="space-between" gap={1}>
        <Typography variant="body2" dir="ltr">1 {r.source} = {r.rate} {r.target}</Typography>
        <Typography variant="caption" color="text.secondary">{r.date}</Typography>
      </Stack>)}
    </Stack>
  </Panel>
}

export function Wallets() {
  const t = useT()
  const types = useWalletTypes()
  const language = usePrefs(state => state.language)
  const { data, error, isLoading } = useData<Wallet[]>('wallets/')
  const [editing, setEditing] = useState<Wallet | 'create'>()
  const [posting, setPosting] = useState<EntryPreset>()
  return <>
    <PageTitle title={t('Wallets', 'ארנקים')}
      subtitle={t('Track balances manually. Deposits, withdrawals and transfers are simulated.', 'מעקב ידני אחר יתרות. הפקדות, משיכות והעברות הן הדמיה בלבד.')}
      action={<Button variant="contained" startIcon={<Plus size={18} />} onClick={() => setEditing('create')}>{t('New wallet', 'ארנק חדש')}</Button>} />
    <Notice error={error} />
    {isLoading && <Loading />}
    {!data?.length && !isLoading && <Empty>{t('Create a wallet, then record your opening deposit.', 'צרו ארנק ורשמו הפקדה ראשונית.')}</Empty>}
    <Box display="grid" gap={2} mb={3} gridTemplateColumns="repeat(auto-fill,minmax(min(100%, 315px),1fr))">
      {data?.map(wallet => {
        const Icon = icons[wallet.icon as keyof typeof icons] || WalletIcon
        return <Panel key={wallet.id} sx={{ display: 'flex', flexDirection: 'column', gap: 1.8 }}>
          <Stack direction="row" alignItems="center" gap={1.6}>
            <Box sx={{ display: 'grid', placeItems: 'center', color: wallet.color, bgcolor: wallet.color + '19', borderRadius: '14px', width: 46, height: 46, flexShrink: 0 }}>
              <Icon size={24} />
            </Box>
            <Box flex={1} minWidth={0}>
              <Typography variant="h6" noWrap title={wallet.name}>{wallet.name}</Typography>
              <Typography variant="caption" color="text.secondary">{types[wallet.kind]} · {wallet.currency}</Typography>
            </Box>
            <Tooltip title={t('Edit wallet', 'עריכת ארנק')}><IconButton onClick={() => setEditing(wallet)}><Pencil size={17} /></IconButton></Tooltip>
          </Stack>
          <Box>
            <Typography variant="h4" sx={{ overflowWrap: 'anywhere' }}><bdi dir="ltr">{money(wallet.balance, wallet.currency)}</bdi></Typography>
            <Typography variant="caption" color="text.secondary">{t('Created', 'נוצר')} {new Date(wallet.created_at).toLocaleDateString(language)}</Typography>
          </Box>
          {wallet.status === 'active' ? <Stack direction="row" gap={0.5} flexWrap="wrap">
            {([
              ['deposit', t('Deposit', 'הפקדה'), ArrowDownLeft],
              ['withdrawal', t('Withdraw', 'משיכה'), ArrowUpRight],
              ['transfer', t('Transfer', 'העברה'), ArrowLeftRight],
            ] as const).map(([kind, title, Icon]) => <Button key={kind} size="small" sx={{ px: 0.7 }} onClick={() => setPosting({ wallet: wallet.id, kind })}>
              <Icon size={16} />{title}
            </Button>)}
          </Stack> : <Chip label={t('Archived', 'בארכיון')} />}
          <Divider />
          <Button component={Link} size="small" color="inherit" to={'/transactions?wallet=' + wallet.id}>{t('View transactions', 'הצגת תנועות')}</Button>
        </Panel>
      })}
    </Box>
    <ExchangeRates />
    {!!editing && <WalletEditor wallet={editing === 'create' ? undefined : editing} close={() => setEditing(undefined)} />}
    {posting && <NewTransaction initial={posting} close={() => setPosting(undefined)} />}
  </>
}
