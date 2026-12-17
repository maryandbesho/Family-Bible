// Server-side proxy for Bible text. Two sources are combined here:
//
// 1) api.bible - used for English. New Testament comes from NKJV
//    (BIBLE_ID_NT), Old Testament comes from the Brenton English
//    Septuagint (BIBLE_ID_OT). Both env vars are Vercel Environment
//    Variables and the api.bible key never reaches the browser.
// 2) getBible (api.getbible.net) - used for Arabic (Smith & Van Dyck).
//    This is a free public API, no key needed, covers the whole Bible
//    in one translation.
//
// GET /api/bible?book=GEN&chapter=1              -> English (NKJV/Brenton), { verses, reference, copyright }
// GET /api/bible?book=GEN&chapter=1&lang=ar       -> Arabic (Van Dyck), { verses, reference, copyright, dir: 'rtl' }
// GET /api/bible?q=faith                          -> English search, { results }
// GET /api/bible?list=1                           -> every Bible your api.bible account can access

// GET /api/bible?booksFor=ot   -> lists every book id/name api.bible has
//                                  for the configured Brenton Septuagint
//                                  (BIBLE_ID_OT). Diagnostic only.
// GET /api/bible?chaptersFor=ot&book=EZR -> lists every chapter id inside
//                                  one book of a given edition. Diagnostic
//                                  only - used to find where Ezra ends and
//                                  Nehemiah begins inside the combined
//                                  "Ezra and Nehemiah" book in this
//                                  edition. Safe to leave in; read-only.

import { NextResponse } from 'next/server'

const API_BASE = 'https://rest.api.bible/v1'
const GETBIBLE_BASE = 'https://api.getbible.net/v2'
const BIBLE_ID_NT = process.env.BIBLE_ID_NT || process.env.BIBLE_ID // fallback to old name
const BIBLE_ID_OT = process.env.BIBLE_ID_OT
const API_KEY = process.env.BIBLE_API_KEY

// All 66 books in canonical order. Index (1-based) doubles as the
// numeric book ID getBible expects (e.g. Genesis=1, 1 John=62).
// "testament" decides whether a book is fetched from BIBLE_ID_OT or
// BIBLE_ID_NT on api.bible.
const BOOK_ORDER = [
  ['GEN', 'Genesis', 'OT'], ['EXO', 'Exodus', 'OT'], ['LEV', 'Leviticus', 'OT'], ['NUM', 'Numbers', 'OT'],
  ['DEU', 'Deuteronomy', 'OT'], ['JOS', 'Joshua', 'OT'], ['JDG', 'Judges', 'OT'], ['RUT', 'Ruth', 'OT'],
  ['1SA', '1 Samuel', 'OT'], ['2SA', '2 Samuel', 'OT'], ['1KI', '1 Kings', 'OT'], ['2KI', '2 Kings', 'OT'],
  ['1CH', '1 Chronicles', 'OT'], ['2CH', '2 Chronicles', 'OT'], ['EZR', 'Ezra', 'OT'], ['NEH', 'Nehemiah', 'OT'],
  ['EST', 'Esther', 'OT'], ['JOB', 'Job', 'OT'], ['PSA', 'Psalms', 'OT'], ['PRO', 'Proverbs', 'OT'],
  ['ECC', 'Ecclesiastes', 'OT'], ['SNG', 'Song of Solomon', 'OT'], ['ISA', 'Isaiah', 'OT'], ['JER', 'Jeremiah', 'OT'],
  ['LAM', 'Lamentations', 'OT'], ['EZK', 'Ezekiel', 'OT'], ['DAN', 'Daniel', 'OT'], ['HOS', 'Hosea', 'OT'],
  ['JOL', 'Joel', 'OT'], ['AMO', 'Amos', 'OT'], ['OBA', 'Obadiah', 'OT'], ['JON', 'Jonah', 'OT'],
  ['MIC', 'Micah', 'OT'], ['NAM', 'Nahum', 'OT'], ['HAB', 'Habakkuk', 'OT'], ['ZEP', 'Zephaniah', 'OT'],
  ['HAG', 'Haggai', 'OT'], ['ZEC', 'Zechariah', 'OT'], ['MAL', 'Malachi', 'OT'],
  ['MAT', 'Matthew', 'NT'], ['MRK', 'Mark', 'NT'], ['LUK', 'Luke', 'NT'], ['JHN', 'John', 'NT'],
  ['ACT', 'Acts', 'NT'], ['ROM', 'Romans', 'NT'], ['1CO', '1 Corinthians', 'NT'], ['2CO', '2 Corinthians', 'NT'],
  ['GAL', 'Galatians', 'NT'], ['EPH', 'Ephesians', 'NT'], ['PHP', 'Philippians', 'NT'], ['COL', 'Colossians', 'NT'],
  ['1TH', '1 Thessalonians', 'NT'], ['2TH', '2 Thessalonians', 'NT'], ['1TI', '1 Timothy', 'NT'], ['2TI', '2 Timothy', 'NT'],
  ['TIT', 'Titus', 'NT'], ['PHM', 'Philemon', 'NT'], ['HEB', 'Hebrews', 'NT'], ['JAS', 'James', 'NT'],
  ['1PE', '1 Peter', 'NT'], ['2PE', '2 Peter', 'NT'], ['1JN', '1 John', 'NT'], ['2JN', '2 John', 'NT'],
  ['3JN', '3 John', 'NT'], ['JUD', 'Jude', 'NT'], ['REV', 'Revelation', 'NT'],
]
const USFM_TO_NAME = Object.fromEntries(BOOK_ORDER.map(([usfm, name]) => [usfm, name]))
const bookInfo = (usfm) => {
  const idx = BOOK_ORDER.findIndex((b) => b[0] === usfm)
  if (idx === -1) return null
  return { number: idx + 1, name: BOOK_ORDER[idx][1], testament: BOOK_ORDER[idx][2] }
}

// Turns api.bible's plain-text chapter content (verse numbers wrapped
// in brackets, e.g. "[1] In the beginning...[2] And the earth...")
// into an array of {n, t} verse objects.
//
// Two quirks this specifically handles:
// 1. Some chapters' first verse arrives with NO bracket at all (a common
//    publisher convention: the chapter-initial verse number is left
//    unnumbered since it's implied by the chapter heading). Any text
//    found BEFORE the first "[n]" marker is treated as verse 1, rather
//    than being silently dropped.
// 2. Verse spans like "[1-2]" (two verses combined under one number in
//    the source text) are matched as a single marker rather than having
//    their digits parsed apart, which previously produced a garbage
//    verse entry.
function parseVerses(content) {
  const cleaned = (content || '').replace(/\s+/g, ' ').trim()
  const re = /\[(\d{1,3})(?:-\d{1,3})?\]/g
  const segments = []
  let match
  let cursor = 0
  let pendingNum = null
  while ((match = re.exec(cleaned)) !== null) {
    const text = cleaned.slice(cursor, match.index).trim()
    if (text) segments.push({ n: pendingNum, t: text })
    pendingNum = parseInt(match[1], 10)
    cursor = re.lastIndex
  }
  const tail = cleaned.slice(cursor).trim()
  if (tail) segments.push({ n: pendingNum, t: tail })
  const verses = []
  segments.forEach((seg) => {
    if (!seg.t) return
    verses.push({ n: seg.n === null ? 1 : seg.n, t: seg.t })
  })
  return verses
}

export async function GET(request) {
  const { searchParams } = new URL(request.url)
  const book = searchParams.get('book')
  const chapter = searchParams.get('chapter')
  const q = searchParams.get('q')
  const list = searchParams.get('list')
  const booksFor = searchParams.get('booksFor') // 'ot' | 'nt', diagnostic
  const chaptersFor = searchParams.get('chaptersFor') // 'ot' | 'nt', diagnostic (uses &book=)
  const lang = searchParams.get('lang') || 'en'
  const ot = searchParams.get('ot') // 'nkjv' = read Old Testament books from the NKJV instead of the Brenton Septuagint

  try {
    if (list) {
      if (!API_KEY) return NextResponse.json({ error: 'Set BIBLE_API_KEY in Vercel to use list.' }, { status: 500 })
      return await handleList()
    }
    if (booksFor) {
      if (!API_KEY) return NextResponse.json({ error: 'Set BIBLE_API_KEY in Vercel to use booksFor.' }, { status: 500 })
      const bibleId = booksFor === 'nt' ? BIBLE_ID_NT : BIBLE_ID_OT
      if (!bibleId) return NextResponse.json({ error: `${booksFor === 'nt' ? 'BIBLE_ID_NT' : 'BIBLE_ID_OT'} is not set in Vercel.` }, { status: 500 })
      return await handleBooksFor(bibleId)
    }
    if (chaptersFor) {
      if (!API_KEY) return NextResponse.json({ error: 'Set BIBLE_API_KEY in Vercel to use chaptersFor.' }, { status: 500 })
      if (!book) return NextResponse.json({ error: 'Add &book=XXX (e.g. &book=EZR) to use chaptersFor.' }, { status: 400 })
      const bibleId = chaptersFor === 'nt' ? BIBLE_ID_NT : BIBLE_ID_OT
      if (!bibleId) return NextResponse.json({ error: `${chaptersFor === 'nt' ? 'BIBLE_ID_NT' : 'BIBLE_ID_OT'} is not set in Vercel.` }, { status: 500 })
      return await handleChaptersFor(bibleId, book)
    }
    if (book && chapter) {
      if (lang === 'ar') {
        return await handleArabicChapter(book, chapter)
      }
      if (!API_KEY || !BIBLE_ID_NT || !BIBLE_ID_OT) {
        return NextResponse.json(
          { error: 'Bible API is not fully configured. Need BIBLE_API_KEY, BIBLE_ID_NT, and BIBLE_ID_OT in Vercel.' },
          { status: 500 }
        )
      }
      return await handleChapter(book, chapter, ot)
    }
    if (q) {
      if (!API_KEY || !BIBLE_ID_NT) {
        return NextResponse.json({ error: 'Bible API is not configured for search.' }, { status: 500 })
      }
      return await handleSearch(q)
    }
    return NextResponse.json({ error: 'Provide either book & chapter, q, or list=1' }, { status: 400 })
  } catch (err) {
    return NextResponse.json({ error: 'Bible API request failed', detail: String(err) }, { status: 500 })
  }
}

async function handleList() {
  const url = `${API_BASE}/bibles`
  const res = await fetch(url, { headers: { 'api-key': API_KEY } })
  if (!res.ok) {
    const detail = await res.text()
    return NextResponse.json({ error: `api.bible returned ${res.status}`, detail }, { status: res.status })
  }
  const json = await res.json()
  const bibles = (json.data || []).map((b) => ({
    id: b.id,
    name: b.name,
    nameLocal: b.nameLocal,
    abbreviation: b.abbreviationLocal || b.abbreviation,
    language: b.language?.name,
  })).sort((a, b) => (a.language || '').localeCompare(b.language || ''))
  return NextResponse.json({ count: bibles.length, bibles })
}

// Diagnostic: lists every book id/name api.bible has for a given Bible
// edition, so we can compare against our BOOK_ORDER USFM codes and find
// mismatches (e.g. this edition might file Nehemiah under a different
// code, or not carry it as a separate book at all).
async function handleBooksFor(bibleId) {
  const url = `${API_BASE}/bibles/${bibleId}/books`
  const res = await fetch(url, { headers: { 'api-key': API_KEY } })
  if (!res.ok) {
    const detail = await res.text()
    return NextResponse.json({ error: `api.bible returned ${res.status}`, detail }, { status: res.status })
  }
  const json = await res.json()
  const books = (json.data || []).map((b) => ({ id: b.id, name: b.name, nameLong: b.nameLong }))
  return NextResponse.json({ bibleId, count: books.length, books })
}

// Diagnostic: lists every chapter id inside one book of a given edition -
// used to find where Ezra ends and Nehemiah begins inside the combined
// "Ezra and Nehemiah" book (EZR) in the Brenton Septuagint.
async function handleChaptersFor(bibleId, bookId) {
  const url = `${API_BASE}/bibles/${bibleId}/books/${bookId}/chapters`
  const res = await fetch(url, { headers: { 'api-key': API_KEY } })
  if (!res.ok) {
    const detail = await res.text()
    return NextResponse.json({ error: `api.bible returned ${res.status}`, detail }, { status: res.status })
  }
  const json = await res.json()
  const chapters = (json.data || []).map((c) => ({ id: c.id, number: c.number, reference: c.reference }))
  return NextResponse.json({ bibleId, bookId, count: chapters.length, chapters })
}

// This specific Brenton Septuagint edition (BIBLE_ID_OT) files a few Old
// Testament books under different codes than the standard ones this app
// uses everywhere else (nav, chapter counts, BOOK_ORDER, etc). This map
// translates OUR code to THEIRS only at the moment of building the
// api.bible request - confirmed against this edition's real book list.
const OT_BOOK_CODE_OVERRIDE = {
  EST: 'ESG', // this edition calls it "Esther (Greek)"
  DAN: 'DAG', // this edition calls it "Daniel (Greek)"
}

// This edition doesn't give Nehemiah its own book at all - it's merged
// into "EZR" ("Ezra and Nehemiah") as one continuous 23-chapter book:
// chapters 1-10 are Ezra, chapters 11-23 are Nehemiah's 13 chapters.
// Confirmed directly against this edition's real chapter list.
const NEHEMIAH_CHAPTER_OFFSET = 10

async function handleChapter(book, chapter, ot) {
  const info = bookInfo(book)
  if (!info) return NextResponse.json({ error: `Unknown book code: ${book}` }, { status: 400 })
  // Optional: read Old Testament books from the NKJV (same edition the app
  // already uses for the New Testament) instead of the Brenton Septuagint.
  // NKJV uses the standard book codes and chapter numbering, so none of the
  // Brenton-specific code overrides / Nehemiah offset below apply to it.
  const useNkjvForOT = info.testament === 'OT' && ot === 'nkjv'
  const bibleId = info.testament === 'OT' && !useNkjvForOT ? BIBLE_ID_OT : BIBLE_ID_NT

  let apiBookCode = info.testament === 'OT' && !useNkjvForOT ? (OT_BOOK_CODE_OVERRIDE[book] || book) : book
  let apiChapter = chapter
  if (book === 'NEH' && !useNkjvForOT) {
    apiBookCode = 'EZR'
    apiChapter = String(Number(chapter) + NEHEMIAH_CHAPTER_OFFSET)
  }

  const chapterId = `${apiBookCode}.${apiChapter}`
  const url = `${API_BASE}/bibles/${bibleId}/chapters/${chapterId}` +
    `?content-type=text&include-verse-numbers=true&include-chapter-numbers=false` +
    `&include-notes=false&include-titles=false&include-verse-spans=false`

  const res = await fetch(url, { headers: { 'api-key': API_KEY } })
  if (!res.ok) {
    const detail = await res.text()
    return NextResponse.json({ error: `api.bible returned ${res.status}`, detail }, { status: res.status })
  }
  const json = await res.json()
  const verses = parseVerses(json.data.content || '')
  return NextResponse.json({
    verses,
    // For Nehemiah, api.bible's own reference string would say "Ezra and
    // Nehemiah 11" (its internal combined-book numbering) - override it
    // with the reference the person actually asked for.
    reference: book === 'NEH' && !useNkjvForOT ? `Nehemiah ${chapter}` : json.data.reference,
    copyright: json.data.copyright || null,
    dir: 'ltr',
  })
}

// Van Dyck Arabic, via the free getBible API. Covers the whole Bible
// in one translation, so no OT/NT split is needed here.
async function handleArabicChapter(book, chapter) {
  const info = bookInfo(book)
  if (!info) return NextResponse.json({ error: `Unknown book code: ${book}` }, { status: 400 })

  const url = `${GETBIBLE_BASE}/arabicsv/${info.number}/${chapter}.json`
  const res = await fetch(url)
  if (!res.ok) {
    const detail = await res.text()
    return NextResponse.json({ error: `getBible returned ${res.status}`, detail }, { status: res.status })
  }
  const json = await res.json()
  // getBible's chapter endpoint returns a "verses" array of
  // {chapter, verse, name, text} objects (confirmed via their query
  // API docs; the main chapter endpoint follows the same verse shape).
  const rawVerses = json.verses || json.book?.chapter?.verses || []
  const verses = rawVerses.map((v) => ({
    n: v.verse ?? v.verse_nr ?? v.n,
    t: (v.text || '').trim(),
  })).filter((v) => v.n && v.t)

  return NextResponse.json({
    verses,
    reference: `${info.name} ${chapter}`,
    copyright: 'Smith & Van Dyck Arabic Bible (public domain), via getBible.net',
    dir: 'rtl',
  })
}

async function handleSearch(query) {
  const url = `${API_BASE}/bibles/${BIBLE_ID_NT}/search?query=${encodeURIComponent(query)}&limit=30`
  const res = await fetch(url, { headers: { 'api-key': API_KEY } })
  if (!res.ok) {
    const detail = await res.text()
    return NextResponse.json({ error: `api.bible returned ${res.status}`, detail }, { status: res.status })
  }
  const json = await res.json()
  const rawVerses = json.data?.verses || []
  const results = rawVerses.map((v) => {
    const idParts = (v.id || v.orgId || '').split('.') // e.g. "GEN.1.1"
    const bookId = idParts[0]
    const chapterNum = parseInt(idParts[1], 10)
    const verseNum = parseInt(idParts[2], 10)
    return {
      book: USFM_TO_NAME[bookId] || bookId,
      chapter: chapterNum,
      verse: verseNum,
      text: (v.text || '').replace(/\s+/g, ' ').trim(),
    }
  }).filter((r) => r.book && !isNaN(r.chapter) && !isNaN(r.verse))

  return NextResponse.json({ results })
}
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

export const dynamic = 'force-dynamic'
const PUBLIC_KEY = 'BBIc78d9LoxqtVA4odjkIm3vbqI-OhOzAOgUiKid2XkoV2j7BboUt5UhGINEZmBUiDY3aUDDNJ4cYAnEAqw-xOI'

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
    if (read?.length) continue

    try {
      await webpush.sendNotification(s.subscription, JSON.stringify({ title: 'Family Bible', body: 'Time for today’s reading' }))
      sent++
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
    }
  }
  return NextResponse.json({ sent })
}

