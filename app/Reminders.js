'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const PUBLIC_KEY = 'BBIc78d9LoxqtVA4odjkIm3vbqI-OhOzAOgUiKid2XkoV2j7BboUt5UhGINEZmBUiDY3aUDDNJ4cYAnEAqw-xOI'

function keyBytes(b64) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

export default function Reminders() {
  const [time, setTime] = useState('08:00')
  const [on, setOn] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    (async () => {
      const reg = await navigator.serviceWorker?.getRegistration()
      const sub = await reg?.pushManager?.getSubscription()
      if (!sub) return
      const { data } = await createClient().from('push_subscriptions').select('remind_time').eq('endpoint', sub.endpoint).maybeSingle()
      if (data) { setOn(true); setTime(data.remind_time.slice(0, 5)) }
    })().catch(() => {})
  }, [])

  async function save() {
    setMsg('')
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error('On iPhone, open Family Bible from your home screen icon first.')
      }
      if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked in your phone settings.')
      await navigator.serviceWorker.register('/sw.js')
      const reg = await navigator.serviceWorker.ready
      const sub = (await reg.pushManager.getSubscription()) ||
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) }))
      const supabase = createClient()
      const { error } = await supabase.rpc('claim_push_subscription', {
        p_endpoint: sub.endpoint, p_subscription: sub.toJSON(), p_remind_time: time,
        p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
      if (error) throw error
      setOn(true)
      setMsg('Saved.')
    } catch (e) { setMsg(e.message) }
  }

  async function turnOff() {
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (sub) {
      await createClient().from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
      await sub.unsubscribe()
    }
    setOn(false)
    setMsg('Reminder turned off.')
  }

  return (
    <div style={{ marginBottom: 24 }}>
      <h3 style={{ fontSize: 18, margin: '0 0 8px' }}>Notifications</h3>
      <p style={{ fontSize: 13, margin: '0 0 8px' }}>A daily Verse of the Day and reading reminder, plus occasional family announcements.</p>
      <input type="time" value={time} onChange={(e) => setTime(e.target.value)} style={{ padding: 8, marginRight: 8 }} />
      <button onClick={save} style={{ padding: '8px 14px', marginRight: 8 }}>{on ? 'Update time' : 'Turn on'}</button>
      {on && <button onClick={turnOff} style={{ padding: '8px 14px' }}>Turn off</button>}
      {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
    </div>
  )
}
