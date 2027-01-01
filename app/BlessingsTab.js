'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const field = { width: '100%', boxSizing: 'border-box', padding: 10, fontSize: 16, borderRadius: 8, border: '1px solid rgba(128,128,128,0.4)', marginBottom: 8, fontFamily: 'inherit' }
const button = { padding: '8px 14px', fontSize: 14, cursor: 'pointer', marginRight: 8 }
// Today as YYYY-MM-DD in the phone's own time zone.
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }

export default function BlessingsTab() {
  const supabase = createClient()
  const [items, setItems] = useState([])
  const [text, setText] = useState('')
  const [date, setDate] = useState(today())
  const [editing, setEditing] = useState(null) // { id, text, blessed_on }
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const { data, error } = await supabase.from('blessings').select('*').order('blessed_on', { ascending: false }).order('created_at', { ascending: false })
    if (error) alert('Could not load your blessings: ' + error.message)
    else setItems(data || [])
  }
  useEffect(() => { load() }, [])

  async function run(request, after) {
    setBusy(true)
    const { error } = await request
    setBusy(false)
    if (error) { alert('Could not save: ' + error.message); return }
    after?.()
    load()
  }
  const add = () => text.trim() && run(supabase.from('blessings').insert({ text: text.trim(), blessed_on: date || today() }), () => { setText(''); setDate(today()) })
  const save = () => editing.text.trim() && run(supabase.from('blessings').update({ text: editing.text.trim(), blessed_on: editing.blessed_on || today() }).eq('id', editing.id), () => setEditing(null))
  const remove = (id) => window.confirm('Delete this blessing?') && run(supabase.from('blessings').delete().eq('id', id))

  return (
    <div style={{ maxWidth: 560 }}>
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="How did God bless you?" style={{ ...field, minHeight: 80 }} />
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={field} />
      <button onClick={add} disabled={busy || !text.trim()} style={button}>Add blessing</button>

      <p style={{ fontSize: 13, opacity: 0.7, marginTop: 20 }}>{items.length === 0 ? 'Your list starts with your first blessing.' : `${items.length} blessing${items.length === 1 ? '' : 's'}`}</p>
      {items.map((b) => (
        <div key={b.id} style={{ borderTop: '1px solid rgba(128,128,128,0.3)', padding: '12px 0' }}>
          {editing?.id === b.id ? (
            <>
              <textarea value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} style={{ ...field, minHeight: 80 }} />
              <input type="date" value={editing.blessed_on} onChange={(e) => setEditing({ ...editing, blessed_on: e.target.value })} style={field} />
              <button onClick={save} disabled={busy} style={button}>Save changes</button>
              <button onClick={() => setEditing(null)} style={button}>Cancel</button>
            </>
          ) : (
            <>
              <div style={{ whiteSpace: 'pre-wrap' }}>✨ {b.text}</div>
              <div style={{ fontSize: 12, opacity: 0.6, margin: '4px 0 8px' }}>{new Date(`${b.blessed_on}T12:00:00`).toLocaleDateString()}</div>
              <button onClick={() => setEditing({ id: b.id, text: b.text, blessed_on: b.blessed_on })} style={{ fontSize: 12, marginRight: 8 }}>Edit</button>
              <button onClick={() => remove(b.id)} style={{ fontSize: 12 }}>Delete</button>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
