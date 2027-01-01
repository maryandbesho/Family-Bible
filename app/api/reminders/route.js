import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'
import { VERSE_OF_DAY, USFM } from '@/lib/verseOfDay'

export const dynamic = 'force-dynamic'
const PUBLIC_KEY = 'BBIc78d9LoxqtVA4odjkIm3vbqI-OhOzAOgUiKid2XkoV2j7BboUt5UhGINEZmBUiDY3aUDDNJ4cYAnEAqw-xOI'

const texts = {}
async function verseText(v) {
  const key = `${v.book}|${v.chapter}|${v.verse}`
  if (key in texts) return texts[key]
  texts[key] = ''
  try {
    const res = await fetch(`https://family-bible-ecru.vercel.app/api/bible?book=${USFM[v.book]}&chapter=${v.chapter}&lang=en`)
    const data = await res.json()
    const t = data.verses?.find((x) => x.n === v.verse)?.t || ''
    texts[key] = t.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  } catch (e) { /* fall back to the reference */ }
  return texts[key]
}

// Called every 15 minutes by the database. Safe to call repeatedly:
// each device is claimed for the day before anything is sent.
export async function POST() {
  webpush.setVapidDetails('https://family-bible-ecru.vercel.app', PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY)
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  const { data: subs, error } = await db.from('push_subscriptions').select('*')
  if (error) return NextResponse.json({ error: 'Could not read reminders' }, { status: 500 })

  let sent = 0
  for (const s of subs) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: s.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map((p) => [p.type, p.value]))
    const today = `${parts.year}-${parts.month}-${parts.day}`
    const [h, m] = s.remind_time.split(':').map(Number)
    const late = Number(parts.hour) * 60 + Number(parts.minute) - (h * 60 + m)
    if (late < 0 || late > 60 || s.last_sent === today) continue

    const { data: claimed } = await db.from('push_subscriptions').update({ last_sent: today })
      .eq('endpoint', s.endpoint).or(`last_sent.is.null,last_sent.neq.${today}`).select('endpoint')
    if (!claimed?.length) continue

    const { data: read } = await db.from('reading_log').select('id').eq('user_id', s.user_id).eq('read_date', today).limit(1)
    const doy = Math.floor((Date.UTC(+parts.year, +parts.month - 1, +parts.day) - Date.UTC(+parts.year, 0, 0)) / 86400000)
    const v = VERSE_OF_DAY[doy % VERSE_OF_DAY.length]
    const ref = `${v.book} ${v.chapter}:${v.verse}`
    let text = await verseText(v)
    if (text.length > 220) text = text.slice(0, 217).replace(/\s+\S*$/, '') + '…'
    const body = (text ? `“${text}” — ${ref}` : ref) + (read?.length ? '' : '\nTime for today’s reading')

    try {
      await webpush.sendNotification(s.subscription, JSON.stringify({ title: 'Verse of the Day', body }))
      sent++
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
    }
  }
  // Messages the admin queued from Settings, sent to every device with notifications on.
  const nowIso = new Date().toISOString()
  const { data: due } = await db.from('announcements').select('*').is('sent_at', null).lte('send_at', nowIso)
  for (const a of due || []) {
    const { data: claimed } = await db.from('announcements').update({ sent_at: nowIso }).eq('id', a.id).is('sent_at', null).select('id')
    if (!claimed?.length) continue
    let n = 0
    for (const s of subs) {
      try {
        await webpush.sendNotification(s.subscription, JSON.stringify({ title: a.title, body: a.body, url: a.link ? `/?${a.link}` : '/' }))
        n++
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
      }
    }
    await db.from('announcements').update({ sent_count: n }).eq('id', a.id)
  }

  return NextResponse.json({ sent })
}
