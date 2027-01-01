'use client'
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const QUESTIONS = { thanks: 'What are you thankful for?', heart: 'What are you carrying on your heart today?', tell: 'What do you want to tell God about it?' }
const STEPS = ['people', 'thanks', 'heart', 'tell', 'requests', 'amen']

export default function PrayerMode({ themePalette: t, accent, onAccent, user, familyId, requests, categories, onAddCategory, onPrayerSaved, onExit }) {
  const supabase = createClient()
  const [i, setI] = useState(0)
  const [answers, setAnswers] = useState({})
  const [people, setPeople] = useState([])
  const [prayedFor, setPrayedFor] = useState([])
  const [person, setPerson] = useState({ id: null, name: '', reason: '' })
  const [picked, setPicked] = useState([])
  const [req, setReq] = useState({ title: '', category: categories[0] || 'Other', fresh: '' })
  const [busy, setBusy] = useState(false)
  const end = useRef(null)
  const step = STEPS[i]

  const loadPeople = async () => {
    const { data, error } = await supabase.from('prayer_people').select('*').order('created_at')
    if (error) alert('Could not load your people: ' + error.message)
    else setPeople(data || [])
  }
  useEffect(() => { loadPeople() }, [])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [i])

  const toggle = (set) => (id) => set((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))

  async function savePerson() {
    if (!person.name.trim()) return
    const row = { name: person.name.trim(), reason: person.reason.trim() || null }
    const { error } = person.id
      ? await supabase.from('prayer_people').update(row).eq('id', person.id)
      : await supabase.from('prayer_people').insert(row)
    if (error) { alert('Could not save: ' + error.message); return }
    setPerson({ id: null, name: '', reason: '' })
    loadPeople()
  }
  async function removePerson(p) {
    if (!window.confirm(`Remove ${p.name} from your list?`)) return
    const { error } = await supabase.from('prayer_people').delete().eq('id', p.id)
    if (error) alert('Could not remove: ' + error.message)
    else loadPeople()
  }

  async function addRequest() {
    const title = req.title.trim()
    const category = req.category === '__new' ? req.fresh.trim() : req.category
    if (!title || !category) return
    setBusy(true)
    if (req.category === '__new') await onAddCategory(category)
    const { data, error } = await supabase.from('prayers').insert({ user_id: user.id, family_id: familyId || null, title, category, is_shared: false, is_request: true }).select().single()
    setBusy(false)
    if (error) { alert('Could not add: ' + error.message); return }
    onPrayerSaved(data)
    setPicked((a) => [...a, data.id])
    setReq({ title: '', category, fresh: '' })
  }

  async function finish() {
    const parts = []
    const names = people.filter((p) => prayedFor.includes(p.id)).map((p) => (p.reason ? `${p.name} (${p.reason})` : p.name))
    if (names.length) parts.push(`I prayed for: ${names.join(', ')}`)
    Object.entries(QUESTIONS).forEach(([k, q]) => { if (answers[k]?.trim()) parts.push(`${q}\n${answers[k].trim()}`) })
    const asked = requests.filter((p) => picked.includes(p.id)).map((p) => p.title)
    if (asked.length) parts.push(`I asked God for: ${asked.join(', ')}`)
    if (!parts.length) { onExit(); return }
    setBusy(true)
    const { data, error } = await supabase.from('prayers').insert({ user_id: user.id, family_id: familyId || null, title: 'Time with God', details: parts.join('\n\n'), category: 'Other', is_shared: false, is_request: false }).select().single()
    setBusy(false)
    if (error) { alert('Could not save your prayer: ' + error.message); return }
    onPrayerSaved(data)
    onExit()
  }

  function exit() {
    const started = prayedFor.length || picked.length || Object.values(answers).some((a) => a.trim())
    if (!started || window.confirm('Leave without saving this prayer?')) onExit()
  }

  const field = { width: '100%', boxSizing: 'border-box', padding: 10, fontSize: 16, borderRadius: 10, border: `1px solid ${t.border}`, background: t.surface, color: t.text, marginBottom: 8, fontFamily: 'inherit' }
  const plain = { background: 'none', border: 'none', cursor: 'pointer', color: t.textMuted, fontSize: 13, padding: '4px 6px' }
  const main = { cursor: 'pointer', padding: '10px 22px', borderRadius: 20, border: 'none', background: accent, color: onAccent, fontSize: 15 }
  const ask = (text) => <div style={{ background: t.chip, borderRadius: '16px 16px 16px 4px', padding: '12px 14px', margin: '16px 40px 8px 0', fontFamily: "'Lora', Georgia, serif", fontSize: 17 }}>{text}</div>
  const reply = (text) => <div style={{ background: t.surface, border: `1px solid ${t.border}`, borderRadius: '16px 16px 4px 16px', padding: '10px 14px', margin: '0 0 0 40px', whiteSpace: 'pre-wrap', fontSize: 14 }}>{text || '…'}</div>
  const row = (id, list, set, label, sub) => (
    <label style={{ flex: 1, display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 0' }}>
      <input type="checkbox" checked={list.includes(id)} onChange={() => toggle(set)(id)} style={{ width: 20, height: 20 }} />
      <span>{label}{sub && <span style={{ display: 'block', fontSize: 12, color: t.textMuted }}>{sub}</span>}</span>
    </label>
  )

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, overflowY: 'auto', background: t.bg, color: t.text, fontFamily: "'Inter', system-ui, sans-serif", padding: 'calc(16px + env(safe-area-inset-top, 0px)) 20px calc(32px + env(safe-area-inset-bottom, 0px))' }}>
      <div style={{ maxWidth: 480, margin: '0 auto' }}>
        <div style={{ textAlign: 'right' }}><button onClick={exit} style={plain}>✕ Exit</button></div>

        {STEPS.slice(0, i + 1).map((s, n) => (
          <div key={s}>
            {s === 'people' && ask('Who do you want to pray for?')}
            {QUESTIONS[s] && ask(QUESTIONS[s])}
            {s === 'requests' && ask('What do you want to ask God for?')}
            {s === 'amen' && ask('Sit quietly with God for a moment. He heard you. Amen.')}
            {n < i && s === 'people' && reply(people.filter((p) => prayedFor.includes(p.id)).map((p) => p.name).join(', '))}
            {n < i && QUESTIONS[s] && reply(answers[s])}
            {n < i && s === 'requests' && reply(requests.filter((p) => picked.includes(p.id)).map((p) => p.title).join(', '))}
          </div>
        ))}

        {step === 'people' && (<>
          {people.map((p) => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center' }}>
              {row(p.id, prayedFor, setPrayedFor, p.name, p.reason)}
              <button onClick={() => setPerson({ id: p.id, name: p.name, reason: p.reason || '' })} style={plain}>Edit</button>
              <button onClick={() => removePerson(p)} style={plain}>✕</button>
            </div>
          ))}
          <input value={person.name} onChange={(e) => setPerson({ ...person, name: e.target.value })} placeholder="Name" style={{ ...field, marginTop: 10 }} />
          <input value={person.reason} onChange={(e) => setPerson({ ...person, reason: e.target.value })} placeholder="Why? (e.g. to feel loved)" style={field} />
          <button onClick={savePerson} disabled={!person.name.trim()} style={plain}>{person.id ? 'Save changes' : '+ Add to my list'}</button>
        </>)}

        {QUESTIONS[step] && <textarea key={step} value={answers[step] || ''} onChange={(e) => setAnswers({ ...answers, [step]: e.target.value })} placeholder="Talk to Him..." style={{ ...field, minHeight: 120 }} />}

        {step === 'requests' && (<>
          {requests.map((p) => <div key={p.id} style={{ display: 'flex' }}>{row(p.id, picked, setPicked, p.title, p.category)}</div>)}
          <input value={req.title} onChange={(e) => setReq({ ...req, title: e.target.value })} placeholder="Something new to ask for" style={{ ...field, marginTop: 10 }} />
          <select value={req.category} onChange={(e) => setReq({ ...req, category: e.target.value })} style={field}>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            <option value="__new">+ New category</option>
          </select>
          {req.category === '__new' && <input value={req.fresh} onChange={(e) => setReq({ ...req, fresh: e.target.value })} placeholder="Category name" style={field} />}
          <button onClick={addRequest} disabled={busy || !req.title.trim()} style={plain}>+ Add to my requests</button>
        </>)}

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 20 }}>
          <button onClick={() => setI(i - 1)} style={{ ...plain, visibility: i ? 'visible' : 'hidden' }}>‹ Back</button>
          {step === 'amen'
            ? <button onClick={finish} disabled={busy} style={main}>{busy ? 'Saving...' : 'Save & finish'}</button>
            : <button onClick={() => setI(i + 1)} style={main}>Next</button>}
        </div>
        <div ref={end} />
      </div>
    </div>
  )
}
