import { useEffect, useRef, useState } from 'react'
import { Camera, Check, Image as ImageIcon, RefreshCcw, RotateCcw, X } from 'lucide-react'
import { t } from '../lib/i18n'
import { useStore } from '../lib/store'
import { usePrefs } from '../lib/prefs'
import { fmtDate } from '../lib/format'
import { useImageUrl } from './ui'
import type { Metric } from '../lib/types'

/*
 * Body: a camera with a guide. The chosen reference photo lies see-through over the live camera, so every
 * progress photo is taken from the same spot, angle and distance: line yourself up with it and take the photo.
 * The frame is 3:4 (like the photos), the camera fills it the same way the reference does, and what is saved is
 * exactly the frame. The camera runs at the highest resolution the phone offers and the photo is kept at up to
 * 2000 px (regular uploads are 1000 px).
 */

const MAX_SIDE = 2000
const QUALITY = 0.92

export function GuidedCamera({ onUse, onClose }: { onUse: (blob: Blob) => Promise<void> | void; onClose: () => void }) {
  const metrics = useStore((s) => s.db.metrics)
  const refId = usePrefs((p) => p.bodyRefPhoto)
  const setPrefs = usePrefs((p) => p.setPrefs)
  const photos = metrics.filter((m) => m.photo_path).sort((a, b) => b.date.localeCompare(a.date))
  const ref = photos.find((m) => m.id === refId) ?? null
  const refUrl = useImageUrl(ref?.photo_path)

  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [error, setError] = useState<string | null>(null)
  const [opacity, setOpacity] = useState(0.4)
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null)
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)

  // start (or switch) the camera at the best resolution it offers
  useEffect(() => {
    let off = false
    const start = async () => {
      stream.current?.getTracks().forEach((tr) => tr.stop())
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: facing, width: { ideal: 4032 }, height: { ideal: 3024 } }
        })
        if (off) return s.getTracks().forEach((tr) => tr.stop())
        stream.current = s
        if (video.current) {
          video.current.srcObject = s
          await video.current.play().catch(() => {})
        }
        setError(null)
      } catch {
        setError(t('The camera did not open. Allow camera access for GymLog in your phone settings, then try again.'))
      }
    }
    void start()
    return () => {
      off = true
    }
  }, [facing])
  useEffect(() => () => stream.current?.getTracks().forEach((tr) => tr.stop()), [])
  useEffect(() => () => void (shot && URL.revokeObjectURL(shot.url)), [shot])

  /** the 3:4 frame out of the camera picture, the same crop the screen shows (object-fit: cover) */
  async function take() {
    const v = video.current
    if (!v || !v.videoWidth) return
    const vw = v.videoWidth
    const vh = v.videoHeight
    const target = 3 / 4
    let sw = vw
    let sh = vh
    if (vw / vh > target) sw = Math.round(vh * target)
    else sh = Math.round(vw / target)
    const sx = Math.round((vw - sw) / 2)
    const sy = Math.round((vh - sh) / 2)
    const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh))
    const c = document.createElement('canvas')
    c.width = Math.round(sw * scale)
    c.height = Math.round(sh * scale)
    const g = c.getContext('2d')!
    if (facing === 'user') {
      // the front camera is shown mirrored: save it the way it looked
      g.translate(c.width, 0)
      g.scale(-1, 1)
    }
    g.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height)
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', QUALITY))
    if (blob) setShot({ blob, url: URL.createObjectURL(blob) })
  }

  async function use() {
    if (!shot) return
    setSaving(true)
    try {
      await onUse(shot.blob)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="gc" role="dialog" aria-modal="true" aria-label={t('Camera with guide')}>
      <div className="gc-top">
        <button className="gc-btn" onClick={onClose} aria-label={t('Close')}>
          <X size={22} />
        </button>
        <button className="gc-ref" onClick={() => setPicking(true)}>
          <ImageIcon size={16} aria-hidden />
          {ref ? t('Guide: {d}', { d: fmtDate(ref.date) }) : t('Choose a guide photo')}
        </button>
        {!shot && (
          <button className="gc-btn" onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))} aria-label={t('Switch camera')}>
            <RefreshCcw size={20} />
          </button>
        )}
      </div>

      <div className="gc-frame">
        {shot ? (
          <img src={shot.url} alt="" className="gc-media" />
        ) : (
          <>
            <video ref={video} className={`gc-media${facing === 'user' ? ' mirror' : ''}`} playsInline muted autoPlay />
            {refUrl && <img src={refUrl} alt="" className="gc-media gc-ghost" style={{ opacity }} />}
          </>
        )}
        {error && !shot && <div className="gc-error">{error}</div>}
      </div>

      <div className="gc-bottom">
        {shot ? (
          <div className="gc-actions">
            <button className="btn gc-retake" onClick={() => setShot(null)}>
              <RotateCcw size={18} aria-hidden /> {t('Retake')}
            </button>
            <button className="btn primary gc-use" onClick={use} disabled={saving}>
              <Check size={18} aria-hidden /> {saving ? t('Saving…') : t('Use photo')}
            </button>
          </div>
        ) : (
          <>
            {refUrl && (
              <label className="gc-op">
                <span>{t('Guide')}</span>
                <input type="range" min={0.1} max={0.8} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} aria-label={t('How see-through the guide is')} />
              </label>
            )}
            <button className="gc-shutter" onClick={take} disabled={!!error} aria-label={t('Take photo')}>
              <Camera size={26} aria-hidden />
            </button>
          </>
        )}
      </div>

      {picking && (
        <div className="gc-pick" role="dialog" aria-label={t('Choose a guide photo')}>
          <div className="gc-pick-head">
            <span>{t('Choose a guide photo')}</span>
            <button className="gc-btn" onClick={() => setPicking(false)} aria-label={t('Close')}>
              <X size={20} />
            </button>
          </div>
          <p className="gc-pick-sub">{t('Pick the photo whose spot and angle you want to repeat. It stays your guide until you change it.')}</p>
          {photos.length === 0 && <p className="gc-pick-sub">{t('No photos yet: take your first one, then pick it here.')}</p>}
          <div className="gc-pick-grid">
            {photos.map((m) => (
              <RefTile
                key={m.id}
                m={m}
                on={m.id === refId}
                onPick={() => {
                  setPrefs({ bodyRefPhoto: m.id })
                  setPicking(false)
                }}
              />
            ))}
          </div>
          {refId && (
            <button
              className="btn ghost"
              onClick={() => {
                setPrefs({ bodyRefPhoto: null })
                setPicking(false)
              }}
            >
              {t('No guide')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function RefTile({ m, on, onPick }: { m: Metric; on: boolean; onPick: () => void }) {
  const url = useImageUrl(m.photo_path)
  return (
    <button className={`ph-tile${on ? ' on' : ''}`} onClick={onPick} aria-pressed={on}>
      {url && <img src={url} alt="" />}
      <span className="ph-tile-date">{fmtDate(m.date)}</span>
    </button>
  )
}
