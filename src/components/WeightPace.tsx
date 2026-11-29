import { useState } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { t } from '../lib/i18n'
import { usePrefs } from '../lib/prefs'
import { BodyGoal, GOAL_RANGE, paceTone, PaceStatus, weightPace } from '../lib/weightPace'
import { fmtKg } from '../lib/format'
import { Sheet } from './ui'

const STATUS: Record<PaceStatus, string> = {
  'on-track': 'On track',
  slow: 'A bit slow',
  stalled: 'Stalled',
  fast: 'Too fast',
  'wrong-way': 'Wrong direction',
  'drifting-up': 'Drifting up',
  'drifting-down': 'Drifting down'
}

/** one short line on what to do, per goal and status */
function hint(goal: BodyGoal, s: PaceStatus): string {
  if (s === 'on-track') return goal === 'maintain' ? 'Steady. Keep eating as you are.' : 'Right in the range. Keep going.'
  if (goal === 'gain') {
    if (s === 'fast') return 'Faster than this is mostly fat. Eat a little less.'
    if (s === 'slow') return 'Add a little food, about 100–200 kcal a day.'
    if (s === 'stalled') return 'Your weight is not moving. Add about 200 kcal a day.'
    return 'You are losing weight. Eat more to build.'
  }
  if (goal === 'lose') {
    if (s === 'fast') return 'Losing this fast costs muscle. Eat a little more.'
    if (s === 'slow') return 'Cut a little more, about 100–200 kcal a day.'
    if (s === 'stalled') return 'Your weight is not moving. Cut about 200 kcal a day.'
    return 'You are gaining weight. Cut back a little.'
  }
  return s === 'drifting-up' ? 'Slowly going up. Eat a little less.' : 'Slowly going down. Eat a little more.'
}

const GOALS: { g: BodyGoal; t: string; d: string }[] = [
  { g: 'gain', t: 'Build muscle', d: 'Gain 0.25–0.5% of your weight a week' },
  { g: 'maintain', t: 'Stay the same', d: 'Keep your weight steady' },
  { g: 'lose', t: 'Lose fat', d: 'Lose 0.5–1% of your weight a week' }
]

/** the gauge runs from −1.2 % to +1.2 % of body weight a week (wide enough for every goal range) */
const SPAN = 1.2
const at = (pct: number) => `${((Math.max(-SPAN, Math.min(SPAN, pct)) + SPAN) / (2 * SPAN)) * 100}%`

const sign = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmtKg(Math.abs(Math.round(v * 100) / 100))}`

/** Body: is the weekly trend right for the goal? A small gauge with the target range and a marker. */
export function WeightPace({ rate, bodyKg }: { rate: number | null; bodyKg: number | null }) {
  const goal = usePrefs((p) => p.bodyGoal)
  const setPrefs = usePrefs((p) => p.setPrefs)
  const [open, setOpen] = useState(false)
  const [lo, hi] = GOAL_RANGE[goal]
  const pace = rate != null && bodyKg ? weightPace(goal, rate, bodyKg) : null
  const goalName = GOALS.find((x) => x.g === goal)!.t

  return (
    <>
      <button className="wp" onClick={() => setOpen(true)} aria-label={t('Weight goal: {g}. Change', { g: t(goalName) })}>
        <div className="wp-top">
          {pace ? (
            <span className={`wp-status ${paceTone(pace.status)}`}>
              <span className="wp-dot" aria-hidden />
              {t(STATUS[pace.status])}
            </span>
          ) : (
            <span className="wp-status">{t('Your pace')}</span>
          )}
          <span className="wp-goal">
            {t(goalName)}
            <ChevronRight size={15} aria-hidden />
          </span>
        </div>
        {pace ? (
          <>
            <div className="wp-bar" aria-hidden>
              <span className="wp-zone" style={{ left: at(lo), width: `${((hi - lo) / (2 * SPAN)) * 100}%` }} />
              <span className="wp-zero" style={{ left: at(0) }} />
              <span className={`wp-mark ${paceTone(pace.status)}`} style={{ left: at(pace.pct) }} />
            </div>
            <div className="wp-line">
              <b>
                {sign(rate!)} {t('kg')}
              </b>{' '}
              {t('a week')} · {t('aim')} {sign(pace.kgRange[0])} {t('to')} {sign(pace.kgRange[1])} {t('kg')}
            </div>
            <div className="wp-hint">{t(hint(goal, pace.status))}</div>
          </>
        ) : (
          <div className="wp-hint">{t('Log your weight a few times this month to see your pace.')}</div>
        )}
      </button>
      {open && (
        <Sheet title={t('Weight goal')} onClose={() => setOpen(false)}>
          <div className="list-group exo-list" role="radiogroup" aria-label={t('Weight goal')}>
            {GOALS.map((x) => (
              <button
                key={x.g}
                role="radio"
                aria-checked={goal === x.g}
                className="list-row"
                onClick={() => {
                  setPrefs({ bodyGoal: x.g })
                  setOpen(false)
                }}
              >
                <span className="grow">
                  <span className="exo-t" style={goal === x.g ? { color: 'var(--accent)' } : undefined}>
                    {t(x.t)}
                  </span>
                  <span className="exo-d">{t(x.d)}</span>
                </span>
                {goal === x.g && <Check size={18} color="var(--accent)" aria-hidden />}
              </button>
            ))}
          </div>
          <p className="wp-note" style={{ marginTop: 'var(--s3)' }}>
            {t('The pace is the trend of your weigh-ins over the last 4 weeks. A guide, not a rule.')}
          </p>
        </Sheet>
      )}
    </>
  )
}
