'use client'
import { useState } from 'react'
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
  'Take a moment to pray. Write your prayer here if you like.',
]
const PRAYER_Q = QUESTIONS.length - 1

export default function GuidedReflection({ themePalette, fontScale, user, familyId, onPrayerSaved, onSaved, onExit }) {
  const [answers, setAnswers] = useState({})
  const [busy, setBusy] = useState(false)

  async function finish() {
    setBusy(true)
    const list = QUESTIONS.map((q, i) => ({ q, a: (answers[i] || '').trim() })).filter((x) => x.a)
    try {
      const supabase = createClient()
      if (list.length) {
        const { error } = await supabase.from('reflections').insert({ title: `Year-end reflection ${PAST}`, answers: list })
        if (error) throw error
      }
      const prayer = (answers[PRAYER_Q] || '').trim()
      if (prayer && user) {
        const { data, error } = await supabase.from('prayers').insert({
          user_id: user.id, family_id: familyId || null, title: `🧘 Year-end prayer ${PAST}`, details: prayer, category: 'Other', is_shared: false,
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

  return (
    <div style={{
      position: 'fixed', inset: 0, background: themePalette.bg, color: themePalette.text, zIndex: 1000, overflowY: 'auto',
      padding: '56px 24px 40px', boxSizing: 'border-box', fontFamily: "'Inter', system-ui, sans-serif", zoom: fontScale,
    }}>
      <button onClick={onExit} style={{ position: 'fixed', top: 16, right: 20, fontSize: 13, cursor: 'pointer', background: 'none', border: 'none', opacity: 0.6 }}>✕ Close</button>
      <div style={{ maxWidth: 520, margin: '0 auto' }}>
        <p style={{ fontSize: 20, lineHeight: 1.6, fontFamily: "'Lora', Georgia, serif", marginBottom: 28 }}>{INTRO}</p>
        {QUESTIONS.map((q, i) => (
          <div key={i} style={{ marginBottom: 22 }}>
            <p style={{ fontSize: 17, lineHeight: 1.5, fontFamily: "'Lora', Georgia, serif", margin: '0 0 6px' }}>{i + 1}. {q}</p>
            <textarea value={answers[i] || ''} onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })}
              placeholder="Write here (optional)" style={{ width: '100%', boxSizing: 'border-box', minHeight: 80, padding: 10, fontSize: 16 }} />
            {i === PRAYER_Q && <p style={{ fontSize: 12, opacity: 0.6, margin: '4px 0 0' }}>Saved in the Meditate tab and added to your Prayer list when you finish.</p>}
          </div>
        ))}
        <button onClick={finish} disabled={busy} style={{ fontSize: 15, cursor: 'pointer', padding: '10px 24px' }}>{busy ? 'Saving…' : 'Finish and save'}</button>
        <p style={{ fontSize: 12, opacity: 0.6, marginTop: 12 }}>Only you can see your reflections.</p>
      </div>
    </div>
  )
}
