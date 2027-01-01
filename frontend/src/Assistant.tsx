import { useState } from 'react'
import {
  Alert, Box, Button, Checkbox, Divider, FormControlLabel, MenuItem, Stack, TextField, Typography,
} from '@mui/material'
import { useMutation } from '@tanstack/react-query'
import { LockKeyhole, Sparkles } from 'lucide-react'
import { api, currencies, money, useAuth, useData, useT } from './api'
import { Loading, Notice, PageTitle, Panel } from './ui'

type Preview = {
  summary: {
    income: string; expenses: string; net_savings: string; language: 'en' | 'he'; currency: string
  }
  difference: string
  preview: string | null
}

function Explanation({ preview, reload }: { preview: Preview; reload: () => void }) {
  const t = useT()
  const [consent, setConsent] = useState(false)
  const { currency, language } = preview.summary
  const request = useMutation({
    mutationFn: () => api<{ answer: string }>('assistant/explain/', {
      currency, consent, preview: preview.preview,
    }),
    onSettled: () => setConsent(false),
    retry: false,
  })
  if (!preview.preview) return <Alert icon={<LockKeyhole size={20}/>} severity="info">
    {t('Local summary only. No data was sent to an AI service. AI explanations require a verified, non-demo account and an enabled server.',
      'סיכום מקומי בלבד. לא נשלחו נתונים לשירות בינה מלאכותית. להסבר נדרש חשבון מאומת שאינו חשבון הדגמה ושרת שבו השירות פעיל.')}
  </Alert>
  return <Panel>
    <Stack gap={2}>
      <Typography variant="h2">{t('AI explanation', 'הסבר בעזרת בינה מלאכותית')}</Typography>
      <Typography variant="body2" color="text.secondary">
        {t('OpenAI will receive the three monthly totals above, the currency and the language you selected. Names, notes and individual records stay in SaveVault.',
          'שלושת הסכומים החודשיים שלמעלה, המטבע והשפה שבחרתם יישלחו ל־OpenAI. שמות, הערות ותנועות בודדות יישארו ב־SaveVault.')}
      </Typography>
      <Typography variant="subtitle2">{currency} · {language === 'he' ? 'עברית' : 'English'}</Typography>
      <FormControlLabel control={<Checkbox checked={consent} disabled={request.isPending}
        onChange={event => setConsent(event.target.checked)}/>}
        label={t('I agree to send these totals to OpenAI for this request.',
          'אני מסכים או מסכימה לשלוח סכומים אלה ל־OpenAI לבקשה זו.')}/>
      <Button startIcon={<Sparkles size={17}/>} variant="contained" sx={{ alignSelf: 'start' }}
        disabled={!consent} loading={request.isPending} onClick={() => request.mutate()}>
        {t('Explain this month', 'הסבר לחודש הנוכחי')}
      </Button>
      {request.isError && <Alert severity="warning" action={<Button onClick={reload}>{t('Refresh', 'רענון')}</Button>}>
        {t('Explanation unavailable. Refresh your totals before trying again.',
          'ההסבר אינו זמין. רעננו את הסכומים לפני ניסיון נוסף.')}
      </Alert>}
      {request.data && <Box role="status">
        <Typography dir="auto" sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{request.data.answer}</Typography>
        <Typography variant="caption" color="text.secondary">{t('AI can make mistakes. Check the amounts against your records.',
          'בינה מלאכותית עשויה לטעות. בדקו את הסכומים מול הרישומים שלכם.')}</Typography>
      </Box>}
    </Stack>
  </Panel>
}

export function Assistant() {
  const user = useAuth(s => s.user)!
  const [currency, setCurrency] = useState(user.currency)
  const t = useT()
  const { data, isLoading, error, refetch } = useData<Preview>('assistant/?currency=' + currency + '&language=' + user.language)
  const rows = [
    ['income', t('Income', 'הכנסות')], ['expenses', t('Expenses', 'הוצאות')],
    ['net_savings', t('Net savings', 'חיסכון נטו')],
  ] as const
  return <>
    <PageTitle title={t('Savings assistant', 'עוזר החיסכון')}
      subtitle={t('Review this month’s records in one currency. The assistant cannot change your balances.',
        'סקירת רישומי החודש במטבע אחד. העוזר אינו יכול לשנות את היתרות שלכם.')}
      action={<TextField select value={currency} label={t('Currency', 'מטבע')} sx={{ minWidth: 120 }}
        onChange={event => setCurrency(event.target.value)}>
        {currencies.map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}
      </TextField>}/>
    <Notice error={error}/>
    {isLoading && <Loading/>}
    {data && <Stack gap={2.5}>
      <Panel>
        <Stack gap={2.5}>
          <Typography variant="h2">{t('Month to date', 'מתחילת החודש')}</Typography>
          <Box display="grid" gridTemplateColumns={{ xs: '1fr', sm: 'repeat(3, minmax(0,1fr))' }} gap={2}>
            {rows.map(([field, label]) => <Box key={field}>
              <Typography color="text.secondary" variant="body2">{label}</Typography>
              <Typography variant="h4" sx={{ overflowWrap: 'anywhere' }}>
                <bdi dir="ltr">{money(data.summary[field], currency)}</bdi>
              </Typography>
            </Box>)}
          </Box>
          <Divider/>
          <Typography>
            {data.difference === '0.00' ? t('Recorded income and expenses are equal.', 'סכומי ההכנסות וההוצאות שנרשמו שווים.') : <>
              {data.difference.startsWith('-') ? t('Expenses exceed income by ', 'ההוצאות גבוהות מההכנסות ב־')
                : t('Income exceeds expenses by ', 'ההכנסות גבוהות מההוצאות ב־')}
              <bdi dir="ltr">{money(data.difference.replace(/^-/, ''), currency)}</bdi>.
            </>}
          </Typography>
          <Typography color="text.secondary" variant="body2">{t(
            'Net savings measures the change in savings wallets and goals. Transfers into or out of them can make it differ from income minus expenses.',
            'חיסכון נטו הוא השינוי בארנקי החיסכון וביעדים. העברות אליהם ומהם עשויות ליצור פער בינו לבין ההכנסות בניכוי ההוצאות.')}</Typography>
        </Stack>
      </Panel>
      <Explanation key={data.preview || currency} preview={data} reload={() => refetch()}/>
    </Stack>}
  </>
}
