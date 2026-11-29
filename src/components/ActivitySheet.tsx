import { useState } from 'react'
import { Activity, Bike, Footprints, Mountain, PersonStanding, Trophy, Waves, Flower2, Minus, Plus } from 'lucide-react'
import { t } from '../lib/i18n'
import { useStore } from '../lib/store'
import { ACTIVITIES, ActivityKind, activitySession, fmtDur } from '../lib/activities'
import { todayStr } from '../lib/uid'
import { Sheet } from './ui'

export const ACTIVITY_ICON: Record<ActivityKind, typeof Activity> = {
  climbing: Mountain,
  running: Footprints,
  cycling: Bike,
  swimming: Waves,
  walking: PersonStanding,
  sport: Trophy,
  yoga: Flower2,
  other: Activity
}

const PRESETS = [30, 45, 60, 90, 120]

const dayStr = (offset: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Log something done outside the gym plan: type, day, how long. */
export function ActivitySheet({ onClose, onSaved }: { onClose: () => void; onSaved?: (id: string) => void }) {
  const save = useStore((s) => s.save)
  const toast = useStore((s) => s.toast)
  const userId = useStore((s) => s.user?.id ?? 'local')
  const [kind, setKind] = useState<ActivityKind>('climbing')
  const [date, setDate] = useState(todayStr())
  const [time, setTime] = useState('18:00')
  const [minutes, setMinutes] = useState(60)
  const [note, setNote] = useState('')
  const yesterday = dayStr(-1)
  const today = todayStr()

  function submit() {
    const s = activitySession({ userId, kind, date, time, minutes, note })
    save('sessions', s)
    toast({ kind: 'info', text: t('{a} logged', { a: t(s.name) }), sub: `${fmtDur(minutes)}` })
    onSaved?.(s.id)
    onClose()
  }

  return (
    <Sheet title={t('Log an activity')} onClose={onClose}>
      <div className="stack act">
        <div className="act-kinds" role="radiogroup" aria-label={t('Activity')}>
          {ACTIVITIES.map((a) => {
            const Icon = ACTIVITY_ICON[a.kind]
            return (
              <button key={a.kind} role="radio" aria-checked={kind === a.kind} className={`act-kind${kind === a.kind ? ' on' : ''}`} onClick={() => setKind(a.kind)}>
                <Icon size={20} aria-hidden />
                <span>{t(a.label)}</span>
              </button>
            )
          })}
        </div>

        <div className="act-field">
          <div className="act-l">{t('When')}</div>
          <div className="act-days">
            <button className={`chip${date === today ? ' active' : ''}`} onClick={() => setDate(today)}>
              {t('Today')}
            </button>
            <button className={`chip${date === yesterday ? ' active' : ''}`} onClick={() => setDate(yesterday)}>
              {t('Yesterday')}
            </button>
            <input className="input act-date" type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label={t('Date')} />
            <input className="input act-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label={t('Start time')} />
          </div>
        </div>

        <div className="act-field">
          <div className="act-l">{t('How long')}</div>
          <div className="act-dur">
            <button className="btn icon" onClick={() => setMinutes((m) => Math.max(5, m - 15))} aria-label={t('15 minutes less')}>
              <Minus size={20} />
            </button>
            <div className="act-dur-v">{fmtDur(minutes)}</div>
            <button className="btn icon" onClick={() => setMinutes((m) => Math.min(600, m + 15))} aria-label={t('15 minutes more')}>
              <Plus size={20} />
            </button>
          </div>
          <div className="chips exo-presets">
            {PRESETS.map((v) => (
              <button key={v} className={`chip${minutes === v ? ' active' : ''}`} onClick={() => setMinutes(v)}>
                {fmtDur(v)}
              </button>
            ))}
          </div>
        </div>

        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Note (optional)')} aria-label={t('Note')} />

        <button className="btn primary block" onClick={submit}>
          {t('Save')}
        </button>
      </div>
    </Sheet>
  )
}
