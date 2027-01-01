'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export default function MeditationTab({ onStart, refresh }) {
  const supabase = createClient()
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(null)

  const load = async () => {
    const { data } = await supabase.from('reflections').select('*').order('created_at', { ascending: false })
    setItems(data || [])
  }
  useEffect(() => { load() }, [refresh])

  async function remove(id) {
    if (!window.confirm('Delete this reflection?')) return
    await supabase.from('reflections').delete().eq('id', id)
    load()
  }

  return (
    <div style={{ maxWidth: 560 }}>
      <p style={{ fontSize: 14 }}>Your guided reflections are saved here. Meditations on a verse are saved as notes on that verse.</p>
      <button onClick={onStart} style={{ padding: '8px 14px', marginBottom: 20 }}>🙏 Start the year-end reflection</button>
      {items.length === 0 && <p style={{ fontSize: 13, opacity: 0.7 }}>No reflections saved yet.</p>}
      {items.map((r) => (
        <div key={r.id} style={{ borderTop: '1px solid rgba(128,128,128,0.3)', padding: '12px 0' }}>
          <div onClick={() => setOpen(open === r.id ? null : r.id)} style={{ cursor: 'pointer', fontWeight: 600 }}>
            {r.title} <span style={{ fontWeight: 400, fontSize: 12, opacity: 0.6 }}>· {new Date(r.created_at).toLocaleDateString()}</span>
          </div>
          {open === r.id && (
            <div style={{ marginTop: 8 }}>
              {r.answers.map((x, i) => (
                <div key={i} style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 13, opacity: 0.7 }}>{x.q}</div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{x.a}</div>
                </div>
              ))}
              <button onClick={() => remove(r.id)} style={{ fontSize: 12 }}>Delete</button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
