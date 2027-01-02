'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const VERSE_MARK = 'Meditation'
// Older entries were saved with a symbol before the word; match both.
const VERSE_PREFIX = /^(\u{1F9D8} )?Meditation\n/u
const field = { width: '100%', boxSizing: 'border-box', padding: 10, fontSize: 16, borderRadius: 8, border: '1px solid rgba(128,128,128,0.4)', marginBottom: 8 }
const button = { padding: '8px 14px', fontSize: 14, cursor: 'pointer', marginRight: 8, marginBottom: 8 }

export default function MeditationTab({ onStart, refresh, notes, userId, onDeleteNote, onEditNote }) {
  const supabase = createClient()
  const [reflections, setReflections] = useState([])
  const [open, setOpen] = useState(null)
  const [search, setSearch] = useState('')
  const [writing, setWriting] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState(null) // the meditation being edited

  const load = async () => {
    const { data } = await supabase.from('reflections').select('*').order('created_at', { ascending: false })
    setReflections(data || [])
  }
  useEffect(() => { load() }, [refresh])

  // Verse meditations are stored as notes on the verse; show them here too.
  const fromVerses = (notes || [])
    .filter((n) => n.user_id === userId && VERSE_PREFIX.test(n.text || ''))
    .map((n) => ({ key: `n${n.id}`, id: n.id, verse: true, date: n.created_at, title: `${n.book} ${n.chapter}:${n.verse}`, body: n.text.replace(VERSE_PREFIX, '').trim() }))
  const others = reflections.map((r) => ({
    key: `r${r.id}`, id: r.id, answers: r.answers || [], date: r.created_at, title: r.title,
    body: (r.answers || []).map((x) => (x.q ? `${x.q}\n${x.a}` : x.a)).join('\n\n'),
  }))
  const term = search.trim().toLowerCase()
  const items = [...fromVerses, ...others]
    .filter((i) => !term || `${i.title} ${i.body} ${new Date(i.date).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}`.toLowerCase().includes(term))
    .sort((a, b) => new Date(b.date) - new Date(a.date))

  async function saveFree() {
    if (!body.trim()) return
    setBusy(true)
    const { error } = await supabase.from('reflections').insert({ title: title.trim() || 'My meditation', answers: [{ q: '', a: body.trim() }] })
    setBusy(false)
    if (error) { alert('Could not save: ' + error.message); return }
    setTitle(''); setBody(''); setWriting(false)
    load()
  }

  function startEdit(item) {
    setDraft(item.verse
      ? { key: item.key, body: item.body }
      : { key: item.key, title: item.title, answers: item.answers.map((x) => ({ ...x })) })
  }

  async function saveEdit(item) {
    setBusy(true)
    let ok
    if (item.verse) {
      ok = await onEditNote(item.id, `${VERSE_MARK}\n${draft.body.trim()}`)
    } else {
      const { error } = await supabase.from('reflections').update({ title: draft.title.trim() || item.title, answers: draft.answers }).eq('id', item.id)
      ok = !error
      if (error) alert('Could not save your changes: ' + error.message)
      else await load()
    }
    setBusy(false)
    if (ok) setDraft(null) // on failure, keep what was typed
  }

  async function remove(item) {
    if (item.verse) { await onDeleteNote(item.id); return } // asks before deleting
    if (!window.confirm('Delete this meditation?')) return
    await supabase.from('reflections').delete().eq('id', item.id)
    load()
  }

  let lastDay = null
  return (
    <div style={{ maxWidth: 560 }}>
      <button onClick={() => setWriting((w) => !w)} style={button}>Write freely</button>
      <button onClick={onStart} style={button}>Year-end reflection</button>

      {writing && (
        <div style={{ margin: '8px 0 16px' }}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" style={field} />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write whatever is on your heart..." style={{ ...field, minHeight: 160, fontFamily: 'inherit' }} />
          <button onClick={saveFree} disabled={busy || !body.trim()} style={button}>{busy ? 'Saving...' : 'Save'}</button>
        </div>
      )}

      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search words, verse or date" style={{ ...field, marginTop: 8 }} />

      {items.length === 0 && <p style={{ fontSize: 13, opacity: 0.7 }}>{term ? 'Nothing matches your search.' : 'No meditations saved yet.'}</p>}
      {items.map((item) => {
        const day = new Date(item.date).toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' })
        const showDay = day !== lastDay
        lastDay = day
        return (
          <div key={item.key}>
            {showDay && <h3 style={{ fontSize: 14, margin: '20px 0 4px' }}>{day}</h3>}
            <div style={{ borderTop: '1px solid rgba(128,128,128,0.3)', padding: '12px 0' }}>
              <div onClick={() => setOpen(open === item.key ? null : item.key)} style={{ cursor: 'pointer', fontWeight: 600 }}>
                {item.title}
              </div>
              {open === item.key && draft?.key === item.key && (
                <div style={{ marginTop: 8 }}>
                  {item.verse ? (
                    <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} style={{ ...field, minHeight: 200, fontFamily: 'inherit' }} />
                  ) : (
                    <>
                      <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} style={field} />
                      {draft.answers.map((x, i) => (
                        <div key={i}>
                          {x.q && <div style={{ fontSize: 13, opacity: 0.7, marginBottom: 4 }}>{x.q}</div>}
                          <textarea value={x.a} onChange={(e) => setDraft({ ...draft, answers: draft.answers.map((y, j) => (j === i ? { ...y, a: e.target.value } : y)) })} style={{ ...field, minHeight: 100, fontFamily: 'inherit' }} />
                        </div>
                      ))}
                    </>
                  )}
                  <button onClick={() => saveEdit(item)} disabled={busy} style={button}>{busy ? 'Saving...' : 'Save changes'}</button>
                  <button onClick={() => setDraft(null)} style={button}>Cancel</button>
                </div>
              )}
              {open === item.key && draft?.key !== item.key && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ whiteSpace: 'pre-wrap', marginBottom: 12 }}>{item.body}</div>
                  <button onClick={() => startEdit(item)} style={{ fontSize: 12, marginRight: 8 }}>Edit</button>
                  <button onClick={() => remove(item)} style={{ fontSize: 12 }}>Delete</button>
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
