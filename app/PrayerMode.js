'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const GOLD = '#e8c77e'
const field = { width: '100%', boxSizing: 'border-box', padding: 10, fontSize: 16, borderRadius: 10, border: '1px solid rgba(128,128,128,0.4)', marginBottom: 8, fontFamily: 'inherit' }

// The list of people, managed on the Prayers tab so nothing interrupts the prayer itself.
export function PrayerPeople() {
  const supabase = createClient()
  const [people, setPeople] = useState([])
  const [person, setPerson] = useState({ id: null, name: '', reason: '' })
  const load = async () => {
    const { data, error } = await supabase.from('prayer_people').select('*').order('created_at')
    if (error) alert('Could not load your people: ' + error.message)
    else setPeople(data || [])
  }
  useEffect(() => { load() }, [])
  async function run(request) {
    const { error } = await request
    if (error) { alert('Could not save: ' + error.message); return false }
    load()
    return true
  }
  async function save() {
    if (!person.name.trim()) return
    const row = { name: person.name.trim(), reason: person.reason.trim() || null }
    const table = supabase.from('prayer_people')
    if (await run(person.id ? table.update(row).eq('id', person.id) : table.insert(row))) setPerson({ id: null, name: '', reason: '' })
  }
  const small = { fontSize: 12, marginLeft: 8, cursor: 'pointer' }
  return (
    <div>
      {people.length === 0 && <p style={{ fontSize: 13, opacity: 0.6 }}>No one on your list yet.</p>}
          {people.map((p) => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', padding: '6px 0' }}>
              <span style={{ flex: 1 }}>{p.name}{p.reason && <span style={{ display: 'block', fontSize: 12, opacity: 0.7 }}>{p.reason}</span>}</span>
              <button onClick={() => setPerson({ id: p.id, name: p.name, reason: p.reason || '' })} style={small}>Edit</button>
              <button onClick={() => window.confirm(`Remove ${p.name}?`) && run(supabase.from('prayer_people').delete().eq('id', p.id))} style={small}>Remove</button>
            </div>
          ))}
          <input value={person.name} onChange={(e) => setPerson({ ...person, name: e.target.value })} placeholder="Name" style={field} />
          <input value={person.reason} onChange={(e) => setPerson({ ...person, reason: e.target.value })} placeholder="Why? (e.g. to feel loved)" style={field} />
          <button onClick={save} disabled={!person.name.trim()} style={small}>{person.id ? 'Save changes' : '+ Add person'}</button>
    </div>
  )
}

export default function PrayerMode({ user, familyId, requests, categories, onPrayerSaved, onExit }) {
  const supabase = createClient()
  const [i, setI] = useState(0)
  const [people, setPeople] = useState(null)
  const [words, setWords] = useState({})
  const [picked, setPicked] = useState([])
  const [adding, setAdding] = useState(false)
  const [req, setReq] = useState({ title: '', category: categories[0] || 'Other' })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.from('prayer_people').select('*').order('created_at').then(({ data, error }) => {
      if (error) alert('Could not load your people: ' + error.message)
      setPeople(data || [])
    })
  }, [])

  const screens = ['still', 'thanks', 'heart', ...(people?.length ? people.map((p) => p.id) : ['others']), 'requests', 'amen']
  const screen = screens[i]
  const person = (people || []).find((p) => p.id === screen)
  const next = () => { if (people && screen !== 'amen') setI(i + 1) }

  async function addRequest() {
    if (!req.title.trim() || busy) return
    setBusy(true)
    const { data, error } = await supabase.from('prayers').insert({ user_id: user.id, family_id: familyId || null, title: req.title.trim(), category: req.category, is_shared: false, is_request: true }).select().single()
    setBusy(false)
    if (error) { alert('Could not add: ' + error.message); return }
    onPrayerSaved(data)
    setPicked((a) => [...a, data.id])
    setReq({ ...req, title: '' })
    setAdding(false)
  }

  async function finish() {
    const said = (k) => words[k]?.trim()
    const parts = []
    if (said('thanks')) parts.push(`Lord, thank You for ${said('thanks')}`)
    if (said('heart')) parts.push(`Today I’m carrying ${said('heart')}`)
    ;(people || []).forEach((p) => parts.push(`Lord, I lift up ${p.name}.${p.reason ? ` (${p.reason})` : ''}${said(p.id) ? ` ${said(p.id)}` : ''}`))
    if (said('others')) parts.push(`Lord, I lift up ${said('others')}`)
    const asked = requests.filter((p) => picked.includes(p.id)).map((p) => p.title)
    if (asked.length) parts.push(`Father, I ask You for: ${asked.join(', ')}`)
    setBusy(true)
    const { data, error } = await supabase.from('prayers').insert({ user_id: user.id, family_id: familyId || null, title: 'Time with God', details: [...parts, 'In Jesus’ name, Amen.'].join('\n\n'), category: 'Other', is_shared: false, is_request: false }).select().single()
    setBusy(false)
    if (error) { alert('Could not save your prayer: ' + error.message); return }
    onPrayerSaved(data)
    onExit()
  }

  function exit() {
    const started = picked.length || Object.values(words).some((w) => w.trim())
    if (!started || window.confirm('Leave without saving this prayer?')) onExit()
  }

  const stop = (e) => e.stopPropagation()
  const plain = { background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(243,236,224,0.6)', fontSize: 14, padding: 10 }
  const line = { fontFamily: "'Lora', Georgia, serif", fontSize: 24, lineHeight: 1.5, marginBottom: 20 }
  const write = (key, hint) => <textarea onClick={stop} value={words[key] || ''} onChange={(e) => setWords({ ...words, [key]: e.target.value })} placeholder={hint} style={{ width: '100%', boxSizing: 'border-box', minHeight: 130, background: 'transparent', color: 'inherit', border: 'none', borderBottom: `1px solid ${GOLD}`, fontSize: 18, fontFamily: "'Lora', Georgia, serif", textAlign: 'center', outline: 'none', resize: 'none' }} />

  return (
    <div onClick={next} style={{ position: 'fixed', inset: 0, zIndex: 1000, overflowY: 'auto', background: 'radial-gradient(circle at top, #2b2236, #0f0c16)', color: '#f3ece0', textAlign: 'center', padding: 'calc(12px + env(safe-area-inset-top, 0px)) 24px calc(24px + env(safe-area-inset-bottom, 0px))' }}>
      <style>{'@keyframes prayerFade { from { opacity: 0; transform: translateY(8px) } to { opacity: 1; transform: none } }'}</style>
      <div style={{ maxWidth: 440, margin: '0 auto', minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
        <div onClick={stop} style={{ display: 'flex', justifyContent: 'space-between' }}>
          <button onClick={() => setI(i - 1)} style={{ ...plain, visibility: i ? 'visible' : 'hidden' }}>‹ Back</button>
          <button onClick={exit} style={plain}>✕</button>
        </div>

        <div key={screen} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', animation: 'prayerFade 1.2s ease' }}>
          {screen === 'still' && <><div style={line}>Take a breath. He’s here.</div><div style={{ ...line, fontSize: 17, color: GOLD }}>“Be still, and know that I am God.”<br />Psalm 46:10</div></>}
          {screen === 'thanks' && <><div style={line}>Lord, thank You for…</div>{write('thanks', '')}</>}
          {screen === 'heart' && <><div style={line}>Today I’m carrying…</div>{write('heart', 'Tell Him all about it')}</>}
          {person && <><div style={line}>Lord, I lift up <span style={{ color: GOLD }}>{person.name}</span>.</div>{person.reason && <div style={{ opacity: 0.7, marginBottom: 16 }}>{person.reason}</div>}{write(person.id, 'Your own words, if you like')}</>}
          {screen === 'others' && <><div style={line}>Lord, I lift up…</div>{write('others', 'Who is on your heart?')}<div style={{ opacity: 0.6, fontSize: 13, marginTop: 12 }}>To see names here every time, add them to your People list on the Prayers tab.</div></>}
          {screen === 'requests' && (
            <div onClick={stop}>
              <div style={line}>Father, I ask You for…</div>
              {requests.map((p) => {
                const on = picked.includes(p.id)
                return <button key={p.id} onClick={() => setPicked(on ? picked.filter((x) => x !== p.id) : [...picked, p.id])} style={{ display: 'block', width: '100%', cursor: 'pointer', background: 'none', border: 'none', padding: 10, fontSize: 18, fontFamily: "'Lora', Georgia, serif", color: on ? GOLD : 'rgba(243,236,224,0.5)' }}>{p.title}</button>
              })}
              {adding ? (
                <div style={{ marginTop: 10 }}>
                  <input value={req.title} onChange={(e) => setReq({ ...req, title: e.target.value })} placeholder="Something new" style={field} />
                  <select value={req.category} onChange={(e) => setReq({ ...req, category: e.target.value })} style={field}>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</select>
                  <button onClick={addRequest} disabled={busy} style={plain}>Add</button>
                </div>
              ) : <button onClick={() => setAdding(true)} style={plain}>+ something new</button>}
            </div>
          )}
          {screen === 'amen' && <><div style={line}>In Jesus’ name,<br />Amen.</div><button onClick={(e) => { stop(e); finish() }} disabled={busy} style={{ ...plain, color: GOLD, fontSize: 17 }}>{busy ? 'Saving…' : 'Save & close'}</button></>}
        </div>

        {screen !== 'amen' && <button style={plain}>tap to continue</button>}
      </div>
    </div>
  )
}
