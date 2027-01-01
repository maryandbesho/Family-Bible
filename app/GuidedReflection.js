'use client'
import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'

// A year-end reflection that isn't tied to any verse. It is saved in the
// Meditate tab, and the prayer is also added to the Prayer list.
const now = new Date()
const NEXT = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear()
const PAST = NEXT - 1

const INTRO = `With ${PAST} coming to an end, take a moment to reflect and pray about it, and about your plans for this next year.`
const QUESTIONS = [
  'What is a time you felt God’s presence this year?',
  'What blessings did you have this year?',
  'What did God teach you this year?',
  'What are some of your regrets?',
  'Who do you want to thank, forgive, or make peace with?',
  'What would you like to change about this next year?',
  `What are you hoping and praying for in ${NEXT}? Is there one word or theme you want for the year?`,
]
const PRAYER_Q = QUESTIONS.length // the prayer is the last answer

export default function GuidedReflection({ themePalette, fontScale, accent, user, familyId, onPrayerSaved, onSaved, onExit }) {
  // Same flow as a verse meditation: read, quiet pause, one step per question, review, save.
  const steps = ['read', 'pause', ...QUESTIONS.map((_, i) => `q${i}`), 'prayer', 'review']
  const [step, setStep] = useState('read')
  const [answers, setAnswers] = useState({})
  const [left, setLeft] = useState(45)
  const [busy, setBusy] = useState(false)
  const idx = steps.indexOf(step)
  const next = () => idx < steps.length - 1 && setStep(steps[idx + 1])
  const back = () => {
    let i = idx - 1
    if (steps[i] === 'pause') i -= 1
    if (i >= 0) setStep(steps[i])
  }
  const set = (k, v) => setAnswers((a) => ({ ...a, [k]: v }))

  useEffect(() => {
    if (step !== 'pause') return
    if (left <= 0) { next(); return }
    const t = setTimeout(() => setLeft((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [step, left])

  const labels = [...QUESTIONS, 'Take a moment to pray']

  async function finish() {
    setBusy(true)
    const list = labels.map((q, i) => ({ q, a: (answers[i] || '').trim() })).filter((x) => x.a)
    try {
      const supabase = createClient()
      if (list.length) {
        const { error } = await supabase.from('reflections').insert({ title: `Year-end reflection ${PAST}`, answers: list })
        if (error) throw error
      }
      const prayer = (answers[PRAYER_Q] || '').trim()
      if (prayer && user) {
        const { data, error } = await supabase.from('prayers').insert({
          user_id: user.id, family_id: familyId || null, title: `🧘 Year-end prayer ${PAST}`, details: prayer, category: 'Other', is_shared: false, is_request: false,
        }).select().single()
        if (!error && data) onPrayerSaved?.(data)
      }
      onSaved?.()
    } catch (e) {
      setBusy(false)
      alert('Could not save your reflection: ' + e.message)
      return
    }
    onExit()
  }

  const mm = String(Math.floor(left / 60)).padStart(2, '0')
  const ss = String(left % 60).padStart(2, '0')
  const btn = { fontSize: 14, cursor: 'pointer', padding: '8px 20px' }
  const area = { width: '100%', minHeight: 100, boxSizing: 'border-box', fontSize: 14, padding: 10, marginBottom: 16 }
  const qi = step.startsWith('q') ? Number(step.slice(1)) : null

  return (
    <div style={{
      position: 'fixed', inset: 0, background: themePalette.bg, color: themePalette.text, zIndex: 1000, overflowY: 'auto',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: 24, boxSizing: 'border-box', textAlign: 'center', fontFamily: "'Inter', system-ui, sans-serif", zoom: fontScale,
    }}>
      <button onClick={onExit} style={{ position: 'absolute', top: 16, right: 20, fontSize: 13, cursor: 'pointer', background: 'none', border: 'none', opacity: 0.6 }}>✕ Exit</button>
      <div style={{ maxWidth: 480, width: '100%' }}>
        <p style={{ fontSize: 12, letterSpacing: 1, opacity: 0.5, marginBottom: 4 }}>YEAR-END REFLECTION</p>
        <p style={{ fontSize: step === 'read' ? 22 : 16, lineHeight: 1.6, marginBottom: 28, fontFamily: "'Lora', Georgia, serif" }}>{INTRO}</p>

        {step === 'read' && (<>
          <p style={{ fontSize: 13, opacity: 0.6, marginBottom: 20 }}>Take a moment to read it slowly.<br />Consider turning on Do Not Disturb before you begin.</p>
          <button onClick={next} style={btn}>Continue</button>
        </>)}

        {step === 'pause' && (<>
          <p style={{ fontSize: 13, opacity: 0.6, marginBottom: 12 }}>Sit quietly with this past year for a moment...</p>
          <p style={{ fontSize: 28, fontVariantNumeric: 'tabular-nums', marginBottom: 20 }}>{mm}:{ss}</p>
          <button onClick={next} style={{ fontSize: 13, cursor: 'pointer', background: 'none', border: 'none', textDecoration: 'underline', opacity: 0.7 }}>Skip ahead</button>
        </>)}

        {qi !== null && (<>
          <p style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>{QUESTIONS[qi]}</p>
          <textarea value={answers[qi] || ''} onChange={(e) => set(qi, e.target.value)} autoFocus placeholder="Write freely..." style={area} />
          <button onClick={next} style={btn}>Next</button>
        </>)}

        {step === 'prayer' && (<>
          <p style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>Take a moment to pray</p>
          <p style={{ fontSize: 12, opacity: 0.6, marginBottom: 12 }}>This will be saved in your Meditate tab and added to your Prayer List.</p>
          <textarea value={answers[PRAYER_Q] || ''} onChange={(e) => set(PRAYER_Q, e.target.value)} autoFocus placeholder="Lord, thank You for..." style={area} />
          <button onClick={next} style={btn}>Next</button>
        </>)}

        {step === 'review' && (<>
          <p style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>Review before saving</p>
          <div style={{ textAlign: 'left', fontSize: 13, marginBottom: 16 }}>
            {labels.map((q, i) => (
              <div key={i}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, marginTop: 10 }}>{q}</label>
                <textarea value={answers[i] || ''} onChange={(e) => set(i, e.target.value)} style={{ width: '100%', minHeight: 60, boxSizing: 'border-box', fontSize: 13, padding: 8 }} />
              </div>
            ))}
          </div>
          <button onClick={finish} disabled={busy} style={btn}>{busy ? 'Saving...' : 'Save & Finish'}</button>
        </>)}

        {step !== 'read' && (
          <button onClick={back} style={{ display: 'block', margin: '16px auto 0', fontSize: 14, cursor: 'pointer', padding: '8px 16px', background: 'none', border: 'none', color: themePalette.text, opacity: 0.7 }}>‹ Back</button>
        )}

        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 28 }}>
          {steps.map((s, i) => (
            <span key={s} style={{ width: 6, height: 6, borderRadius: '50%', background: i <= idx ? accent : themePalette.hairline }} />
          ))}
        </div>
      </div>
    </div>
  )
}
