import { useState } from 'react'
import {
  Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider,
  MenuItem, Stack, TextField, Typography,
} from '@mui/material'
import { useMutation } from '@tanstack/react-query'
import { Award, Check, Flame, History, Plus, Trophy } from 'lucide-react'
import { useData, useSave, useT } from './api'
import { Field } from './Transactions'
import { Empty, Loading, Notice, PageTitle, Panel, Progress } from './ui'

type Challenge = {
  id: number; name: string; task: string; kind: '30_day' | '52_week' | 'no_spend' | 'emergency' | 'custom'
  start: string; steps: number; count: number; streak: number; history: string[]
  done: boolean; paused: boolean; completed_at: string | null
  badges: ('started' | 'halfway' | 'finished')[]
}

function useKinds() {
  const t = useT()
  return {
    '30_day': t('30 days of saving', '30 ימי חיסכון'),
    '52_week': t('52 weeks of saving', '52 שבועות של חיסכון'),
    no_spend: t('No-spend days', 'ימים ללא הוצאות'),
    emergency: t('Emergency fund', 'קרן חירום'),
    custom: t('Custom challenge', 'אתגר מותאם אישית'),
  }
}

function NewChallenge({ close }: { close: () => void }) {
  const t = useT()
  const kinds = useKinds()
  const [kind, setKind] = useState('30_day')
  const save = useSave()
  const create = useMutation({
    mutationFn: (form: FormData) => save('challenges/', { ...Object.fromEntries(form), kind }),
    onSuccess: close,
  })
  return <Dialog open fullWidth maxWidth="xs" onClose={create.isPending ? undefined : close}>
    <form onSubmit={event => {
      event.preventDefault()
      create.mutate(new FormData(event.currentTarget))
    }}>
      <DialogTitle>{t('New challenge', 'אתגר חדש')}</DialogTitle>
      <DialogContent>
        <Stack gap={2.25}>
          <Field label={t('Challenge type', 'סוג האתגר')} value={kind} onChange={e => setKind(e.target.value)}>
            {Object.entries(kinds).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
          </Field>
          <TextField name="name" label={t('Challenge name', 'שם האתגר')} required slotProps={{ htmlInput: { maxLength: 90 } }} />
          <TextField name="task" required label={kind === '52_week' ? t('Weekly task', 'משימה שבועית') : t('Daily task', 'משימה יומית')}
            slotProps={{ htmlInput: { maxLength: 180 } }} />
          {!['30_day', '52_week'].includes(kind) && <TextField name="steps" type="number" defaultValue={30} required
            label={t('Target days', 'מספר ימי היעד')} slotProps={{ htmlInput: { min: 1, max: 365 } }} />}
          <Typography color="text.secondary" variant="body2">
            {kind === '52_week'
              ? t('Check in once every seven days, starting today.', 'אפשר לדווח פעם בשבעה ימים, החל מהיום.')
              : t('Check in once a day, starting today.', 'אפשר לדווח פעם ביום, החל מהיום.')}
          </Typography>
        </Stack>
        <Notice error={create.error} />
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={create.isPending}>{t('Cancel', 'ביטול')}</Button>
        <Button type="submit" variant="contained" loading={create.isPending}>{t('Start challenge', 'התחלת האתגר')}</Button>
      </DialogActions>
    </form>
  </Dialog>
}

function ChallengePanel({ challenge }: { challenge: Challenge }) {
  const t = useT()
  const kinds = useKinds()
  const save = useSave()
  const [history, setHistory] = useState(false)
  const weekly = challenge.kind === '52_week'
  const labels = {
    started: t('Started', 'התחלתם'),
    halfway: t('Halfway', 'מחצית הדרך'),
    finished: t('Finished', 'סיימתם'),
  }
  const update = useMutation({
    mutationFn: (action: 'checkin' | 'pause') => {
      const url = 'challenges/' + challenge.id + '/'
      return action === 'checkin' ? save(url + 'checkin/', {}) : save(url, { paused: !challenge.paused }, 'PATCH')
    },
  })
  return <Panel component="article" sx={{ display: 'flex', flexDirection: 'column', gap: 2, overflowWrap: 'anywhere' }}>
    <Stack direction="row" gap={1.5} alignItems="center">
      <Box color="primary.main" bgcolor="action.selected" sx={{ p: 1.4, borderRadius: '14px', display: 'flex' }}>
        <Trophy size={23} />
      </Box>
      <Box flex={1}>
        <Typography variant="h3">{challenge.name}</Typography>
        <Typography variant="caption" color="text.secondary">{kinds[challenge.kind]} · <bdi>{challenge.start}</bdi></Typography>
      </Box>
      {challenge.paused && <Chip size="small" label={t('Paused', 'מושהה')} />}
    </Stack>
    <Typography variant="body2">{challenge.task}</Typography>
    <Stack gap={1}>
      <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="space-between">
        <Typography variant="subtitle2"><bdi dir="ltr">{challenge.count} / {challenge.steps}</bdi> {weekly ? t('weeks', 'שבועות') : t('days', 'ימים')}</Typography>
        <Stack direction="row" gap={0.6} alignItems="center">
          <Flame size={16} color="#e58528" />
          <Typography variant="body2">{t('Current streak', 'רצף נוכחי')} · {challenge.streak}</Typography>
        </Stack>
      </Stack>
      <Progress label={challenge.name} value={String(100 * challenge.count / challenge.steps)} />
    </Stack>
    {!!challenge.badges.length && <Stack direction="row" flexWrap="wrap" gap={0.6}>
      {challenge.badges.map(badge => <Chip key={badge} size="small" variant="outlined" color="success"
        icon={<Award size={15} />} label={labels[badge]} />)}
    </Stack>}
    <Notice error={update.error} />
    <Divider sx={{ mt: 'auto' }} />
    <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
      {challenge.completed_at
        ? <Typography variant="subtitle2" color="success.main">{t('Completed', 'הושלם')} · <bdi>{challenge.completed_at}</bdi></Typography>
        : <>
          {!challenge.paused && <Button size="small" variant="contained" startIcon={<Check size={16} />}
            disabled={challenge.done || update.isPending} onClick={() => update.mutate('checkin')}>
            {challenge.done ? t('Checked in', 'הדיווח נרשם') : t('Check in', 'דיווח על ביצוע')}
          </Button>}
          <Button size="small" disabled={update.isPending} onClick={() => update.mutate('pause')}>
            {challenge.paused ? t('Resume', 'המשך') : t('Pause', 'השהיה')}
          </Button>
        </>}
      <Button size="small" color="inherit" startIcon={<History size={16} />} onClick={() => setHistory(true)}>
        {t('History', 'היסטוריה')}
      </Button>
    </Stack>
    <Dialog open={history} maxWidth="xs" fullWidth onClose={() => setHistory(false)}>
      <DialogTitle>{t('Check-in history', 'היסטוריית דיווחים')}</DialogTitle>
      <DialogContent>
        {!challenge.history.length && <Empty>{t('No check-ins yet.', 'אין עדיין דיווחים.')}</Empty>}
        <Stack component="ul" sx={{ p: 0, m: 0 }} gap={1}>
          {challenge.history.map(date => <Stack component="li" key={date} direction="row" alignItems="center" gap={1.2}>
            <Check size={16} /><bdi>{date}</bdi>
          </Stack>)}
        </Stack>
      </DialogContent>
      <DialogActions><Button onClick={() => setHistory(false)}>{t('Close', 'סגירה')}</Button></DialogActions>
    </Dialog>
  </Panel>
}

export function Challenges() {
  const t = useT()
  const [creating, setCreating] = useState(false)
  const { data, error, isLoading } = useData<Challenge[]>('challenges/')
  return <>
    <PageTitle title={t('Challenges', 'אתגרים')}
      subtitle={t('Check in to track a habit. Check-ins never change balances.', 'תעדו את ההרגלים שלכם. דיווחים אינם משנים את היתרות.')}
      action={<Button variant="contained" startIcon={<Plus size={18} />} onClick={() => setCreating(true)}>{t('New challenge', 'אתגר חדש')}</Button>} />
    {isLoading && <Loading />}
    <Notice error={error} />
    {data?.length === 0 && <Panel><Empty>{t('Start your first daily or weekly challenge.', 'התחילו אתגר יומי או שבועי ראשון.')}</Empty></Panel>}
    <Box display="grid" gap={2.25} gridTemplateColumns="repeat(auto-fill, minmax(min(100%, 340px), 1fr))">
      {data?.map(challenge => <ChallengePanel key={challenge.id} challenge={challenge} />)}
    </Box>
    {creating && <NewChallenge close={() => setCreating(false)} />}
  </>
}
