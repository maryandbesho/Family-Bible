'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

// Only shown to the app's admin. Messages go to everyone who has turned on
// notifications, within about 15 minutes of the send time.
export default function SendNotification() {
  const supabase = createClient()
  const [admin, setAdmin] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [when, setWhen] = useState('')
  const [link, setLink] = useState('')
  const [armed, setArmed] = useState(false)
  const [recent, setRecent] = useState([])
  const [msg, setMsg] = useState('')

  const load = async () => {
    const { data } = await supabase.from('announcements').select('title,send_at,sent_at,sent_count').order('created_at', { ascending: false }).limit(5)
    setRecent(data || [])
  }
  useEffect(() => {
    supabase.rpc('is_admin').then(({ data }) => { if (data === true) { setAdmin(true); load() } })
  }, [])
  if (!admin) return null

  async function send() {
    if (!title.trim() || !body.trim()) { setMsg('Add a title and a message.'); setArmed(false); return }
    if (!armed) { setArmed(true); setMsg(''); return }
    const { error } = await supabase.from('announcements').insert({
      title: title.trim(), body: body.trim(), link: link || null, send_at: when ? new Date(when).toISOString() : new Date().toISOString(),
    })
    setArmed(false)
    if (error) { setMsg(error.message); return }
    setTitle(''); setBody(''); setWhen(''); setLink('')
    setMsg('Queued. It goes out within about 15 minutes of the send time.')
    load()
  }

  const box = { display: 'block', width: '100%', boxSizing: 'border-box', padding: 8, marginBottom: 8, fontSize: 16 }
  return (
    <div style={{ marginBottom: 24 }}>
      <h3 style={{ fontSize: 18, margin: '0 0 8px' }}>Send a notification to everyone</h3>
      <input style={box} placeholder="Title" value={title} maxLength={60} onChange={(e) => { setTitle(e.target.value); setArmed(false) }} />
      <textarea style={{ ...box, minHeight: 90 }} placeholder="Message" value={body} maxLength={300} onChange={(e) => { setBody(e.target.value); setArmed(false) }} />
      <label style={{ fontSize: 13 }}>Send at (leave empty to send now)
        <input type="datetime-local" style={box} value={when} onChange={(e) => { setWhen(e.target.value); setArmed(false) }} />
      </label>
      <label style={{ fontSize: 13 }}>When tapped, open
        <select style={box} value={link} onChange={(e) => { setLink(e.target.value); setArmed(false) }}>
          <option value="">The app (Home)</option>
          <option value="meditate=newyear">The year-end reflection</option>
        </select>
      </label>
      <button onClick={send} style={{ padding: '8px 14px' }}>{armed ? 'Tap again to send to everyone' : 'Send'}</button>
      {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
      {recent.length > 0 && (
        <div style={{ fontSize: 13, marginTop: 8 }}>
          {recent.map((a, i) => (
            <div key={i}>{a.title} · {a.sent_at ? `sent to ${a.sent_count ?? '?'} devices` : `scheduled ${new Date(a.send_at).toLocaleString()}`}</div>
          ))}
        </div>
      )}
    </div>
  )
}
