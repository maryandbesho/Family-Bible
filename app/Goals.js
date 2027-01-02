'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const PRESETS = { communion: ['Communion', 'month', 1], confession: ['Confession', 'month', 1], prayer: ['Pray', 'week', 2], custom: ['', 'week', 1] }
const day = (d) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const input = { padding: 9, fontSize: 16, borderRadius: 10, border: '1px solid rgba(128,128,128,0.4)', marginRight: 6, marginBottom: 8, boxSizing: 'border-box' }

// Things to confess stay on this phone only; they are never sent to the database.
function ConfessionList({ userId }) {
  const key = `confession-list-${userId}`
  const [items, setItems] = useState([])
  const [text, setText] = useState('')
  useEffect(() => { try { setItems(JSON.parse(localStorage.getItem(key)) || []) } catch (e) {} }, [key])
  const save = (next) => {
    try { localStorage.setItem(key, JSON.stringify(next)); setItems(next); return true }
    catch (e) { alert('This phone could not save your list.'); return false }
  }
  return (
    <div style={{ marginTop: 8 }}>
      {items.map((t, i) => (
        <div key={i} style={{ display: 'flex', padding: '4px 0', fontSize: 14 }}>
          <span style={{ flex: 1, whiteSpace: 'pre-wrap' }}>{t}</span>
          <button onClick={() => save(items.filter((_, j) => j !== i))} style={{ cursor: 'pointer' }}>✕</button>
        </div>
      ))}
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Something to remember for confession" style={{ ...input, width: '100%' }} />
      <button onClick={() => text.trim() && save([...items, text.trim()]) && setText('')} style={input}>Add</button>
      {items.length > 0 && <button onClick={() => window.confirm('Clear your whole list?') && save([])} style={input}>Clear after confession</button>}
    </div>
  )
}

export default function Goals({ userId, confessionLog, communionLog, prayers, onLog, onDeleteLog, style }) {
  const supabase = createClient()
  const [goals, setGoals] = useState([])
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState({ kind: 'communion', name: 'Communion', period: 'month', times: 1 })
  const [showList, setShowList] = useState(false)
  const [history, setHistory] = useState(null) // which goal's dates are open

  const load = async () => {
    const { data, error } = await supabase.from('goals').select('*').order('created_at')
    if (error) alert('Could not load your goals: ' + error.message)
    else setGoals(data || [])
  }
  useEffect(() => { load() }, [])
  async function run(request) {
    const { error } = await request
    if (error) alert('Could not save: ' + error.message)
    else load()
    return !error
  }

  const pick = (kind) => { const [name, period, times] = PRESETS[kind]; setDraft({ kind, name, period, times }) }
  async function add() {
    if (draft.name.trim() && await run(supabase.from('goals').insert({ ...draft, name: draft.name.trim() }))) setAdding(false)
  }

  const now = new Date()
  const starts = { week: day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay())), month: day(new Date(now.getFullYear(), now.getMonth(), 1)) }
  function count(g) {
    let dates = g.done_dates || []
    if (g.kind === 'confession') dates = confessionLog.map((c) => c.log_date)
    if (g.kind === 'communion') dates = communionLog.map((c) => c.log_date)
    if (g.kind === 'prayer') dates = dates.concat(prayers.filter((p) => p.user_id === userId && p.title === 'Time with God').map((p) => day(new Date(p.created_at))))
    return new Set(dates.filter((d) => d >= starts[g.period] && d <= day(now))).size
  }
  const done = (g) => (g.kind === 'confession' || g.kind === 'communion')
    ? onLog(g.kind)
    : run(supabase.from('goals').update({ done_dates: [...new Set([...(g.done_dates || []), day(new Date())])] }).eq('id', g.id))

  return (
    <div style={style}>
      <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>My goals</h3>
      {goals.map((g) => {
        const n = count(g)
        return (
          <div key={g.id} style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: 1 }}>{g.name}<span style={{ display: 'block', fontSize: 12, opacity: 0.65 }}>{Math.min(n, g.times)} of {g.times} this {g.period}</span></span>
              <button onClick={() => done(g)} disabled={n >= g.times} style={{ cursor: 'pointer' }}>{n >= g.times ? '✓ Done' : 'Done today'}</button>
              <button onClick={() => window.confirm(`Remove the ${g.name} goal?`) && run(supabase.from('goals').delete().eq('id', g.id))} style={{ cursor: 'pointer', background: 'none', border: 'none', color: 'inherit', opacity: 0.5 }}>✕</button>
            </div>
            <div style={{ height: 6, borderRadius: 3, background: 'rgba(128,128,128,0.25)', marginTop: 6 }}>
              <div style={{ height: 6, borderRadius: 3, width: `${Math.min(100, (n / g.times) * 100)}%`, background: 'currentColor', opacity: 0.6 }} />
            </div>
            {(g.kind === 'confession' || g.kind === 'communion') && (
              <button onClick={() => setHistory(history === g.id ? null : g.id)} style={{ background: 'none', border: 'none', padding: '6px 12px 6px 0', color: 'inherit', textDecoration: 'underline', cursor: 'pointer', fontSize: 13 }}>Dates</button>
            )}
            {history === g.id && (
              <div style={{ fontSize: 13 }}>
                <div style={{ marginBottom: 6 }}>Add another day: <input type="date" max={day(now)} onChange={(e) => { if (e.target.value && window.confirm(`Log ${g.name} on ${e.target.value}?`)) onLog(g.kind, e.target.value) }} style={input} /></div>
                {(g.kind === 'confession' ? confessionLog : communionLog).map((c) => (
                  <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
                    <span>{new Date(`${c.log_date}T12:00:00`).toLocaleDateString()}{c.note ? ` · ${c.note}` : ''}</span>
                    <button onClick={() => window.confirm('Delete this date?') && onDeleteLog(g.kind, c.id)} style={{ cursor: 'pointer' }}>✕</button>
                  </div>
                ))}
              </div>
            )}
            {g.kind === 'confession' && (<>
              <button onClick={() => setShowList((v) => !v)} style={{ background: 'none', border: 'none', padding: '6px 0', color: 'inherit', textDecoration: 'underline', cursor: 'pointer', fontSize: 13 }}>{showList ? 'Hide' : 'Open'} my confession list</button>
              {showList && <ConfessionList userId={userId} />}
            </>)}
          </div>
        )
      })}
      {adding ? (
        <div>
          <select value={draft.kind} onChange={(e) => pick(e.target.value)} style={input}>
            <option value="communion">Communion</option><option value="confession">Confession</option><option value="prayer">Prayer</option><option value="custom">My own goal</option>
          </select>
          {draft.kind === 'custom' && <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Goal name" style={input} />}
          <select value={draft.times} onChange={(e) => setDraft({ ...draft, times: Number(e.target.value) })} style={input}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}×</option>)}</select>
          <select value={draft.period} onChange={(e) => setDraft({ ...draft, period: e.target.value })} style={input}><option value="week">a week</option><option value="month">a month</option></select>
          <button onClick={add} style={input}>Save goal</button>
          <button onClick={() => setAdding(false)} style={input}>Cancel</button>
        </div>
      ) : <button onClick={() => setAdding(true)} style={{ cursor: 'pointer' }}>+ Add a goal</button>}
    </div>
  )
}
