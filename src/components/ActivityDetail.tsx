import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, Trash2 } from 'lucide-react'
import { t, dateLocale, tm } from '../lib/i18n'
import { useStore } from '../lib/store'
import type { Session } from '../lib/types'
import { activityInfo, fmtDur } from '../lib/activities'
import { ACTIVITY_ICON } from './ActivitySheet'
import { Confirm } from './ui'

/** History → an activity: what, when, how long, the note; delete it. */
export function ActivityDetail({ s }: { s: Session }) {
  const nav = useNavigate()
  const remove = useStore((st) => st.remove)
  const [confirm, setConfirm] = useState(false)
  const a = s.data.activity!
  const info = activityInfo(a.kind)
  const Icon = ACTIVITY_ICON[a.kind]
  const start = new Date(s.started_at)
  const worked = Object.keys(info.muscles)
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="page-head">
        <button className="btn icon ghost" onClick={() => nav(-1)} aria-label={t('Back')}>
          <ChevronLeft size={22} />
        </button>
        <div className="grow">
          <h1>{t(s.name)}</h1>
          <div className="sub">{start.toLocaleDateString(dateLocale, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        </div>
      </div>
      <div className="card act-hero">
        <span className="ico-tile g act-hero-ico" aria-hidden>
          <Icon size={26} />
        </span>
        <div>
          <div className="act-hero-v">{fmtDur(a.minutes)}</div>
          <div className="small muted">
            {t(info.label)} · {start.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' })}
          </div>
        </div>
      </div>
      {s.notes && <div className="card small" style={{ whiteSpace: 'pre-wrap' }}>{s.notes}</div>}
      {worked.length > 0 && <div className="small muted">{t('Counts for muscle recovery: {m}', { m: worked.map(tm).join(', ') })}</div>}
      <button className="btn ghost danger-text" onClick={() => setConfirm(true)} style={{ alignSelf: 'center' }}>
        <Trash2 size={16} aria-hidden /> {t('Delete this activity')}
      </button>
      {confirm && (
        <Confirm
          title={t('Delete this activity?')}
          confirmLabel={t('Delete')}
          danger
          onConfirm={() => {
            remove('sessions', s.id)
            nav('/history', { replace: true })
          }}
          onClose={() => setConfirm(false)}
        />
      )}
    </div>
  )
}
