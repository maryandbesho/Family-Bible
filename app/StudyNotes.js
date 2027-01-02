'use client'
import { useEffect, useState } from 'react'

// The notes are read from your own PDF and kept only in this browser (IndexedDB).
const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174'
let cache = null
const listeners = new Set()

function store(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('family-bible-osb', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('kv')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', mode)
      const req = run(tx.objectStore('kv'))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = tx.onabort = () => reject(tx.error)
    }
  })
}

function publish(notes) { cache = notes; listeners.forEach((l) => l(notes)) }

let loading = null
function useNotes() {
  const [notes, setNotes] = useState(cache)
  useEffect(() => {
    listeners.add(setNotes)
    if (cache) setNotes(cache)
    else loading = loading || store('readonly', (s) => s.get('notes')).then((n) => n && publish(n)).catch(() => {})
    return () => listeners.delete(setNotes)
  }, [])
  return notes
}

function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib)
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = `${CDN}/pdf.min.js`
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = `${CDN}/pdf.worker.min.js`; resolve(window.pdfjsLib) }
    s.onerror = () => reject(new Error('Could not load the PDF reader. Check your internet.'))
    document.head.appendChild(s)
  })
}

const NAMES = { '1 Kingdoms': '1 Samuel', '2 Kingdoms': '2 Samuel', '3 Kingdoms': '1 Kings', '4 Kingdoms': '2 Kings', '2 Ezra': 'Ezra', 'Proverbs of Solomon': 'Proverbs', 'Song of Songs': 'Song of Solomon', 'Lamentations of Jeremiah': 'Lamentations' }

export async function extractNotes(pdf, onProgress) {
  const flat = []
  const walk = (items) => (items || []).forEach((i) => { flat.push(i); walk(i.items) })
  walk(await pdf.getOutline())
  const pageOf = async (dest) => {
    const d = typeof dest === 'string' ? await pdf.getDestination(dest) : dest
    return d ? pdf.getPageIndex(d[0]) : -1
  }
  const starts = [[0, 'Genesis']]
  let first = -1
  for (const i of flat) {
    const t = i.title.trim()
    if (t.includes(' Previous ')) {
      const name = t.split(' Previous ')[0].split('(')[0].trim()
      starts.push([await pageOf(i.dest), NAMES[name] || name])
    } else if (t === 'The New Testament') starts.push([await pageOf(i.dest), 'Matthew'])
    else if (t === 'Endnotes') first = await pageOf(i.dest)
  }
  if (first < 0) throw new Error('This doesn’t look like the Orthodox Study Bible PDF.')
  starts.sort((a, b) => a[0] - b[0])
  const textEnd = starts[starts.length - 1][0] + 100

  const notes = {}
  let current = null
  const finish = () => {
    if (!current) return
    const text = current.text.replace(/\s+/g, ' ').trim()
    for (const k of current.keys) notes[k] = notes[k] ? `${notes[k]}\n\n${text}` : text
    current = null
  }
  for (let n = first + 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n)
    const { items } = await page.getTextContent()
    const links = (await page.getAnnotations()).filter((a) => a.subtype === 'Link' && a.dest)
    const words = items.filter((i) => i.str.trim())
    const left = Math.min(...words.map((i) => i.transform[4]))
    for (const it of words) {
      const [x, y] = [it.transform[4], it.transform[5]]
      const m = x - left < 3 && it.str.match(/^\s*(\d{1,3}):(\d{1,3})(?:[-–](\d{1,3}))?([a-z])?/)
      if (!m) { if (current) current.text += ' ' + it.str; continue }
      finish()
      if (m[4]) continue // translation footnotes, not study notes
      const link = links.find((a) => x + 1 >= a.rect[0] && x <= a.rect[2] && y + 3 >= a.rect[1] && y <= a.rect[3])
      if (!link) continue
      const target = await pageOf(link.dest)
      if (target < starts[0][0] || target > textEnd) continue
      const book = starts.filter((s) => s[0] <= target).pop()[1]
      const [from, to] = [Number(m[2]), Number(m[3] || m[2])]
      const keys = []
      for (let v = from; v <= Math.max(from, to) && v < from + 80; v++) keys.push(`${book}|${m[1]}|${v}`)
      current = { keys, text: it.str.slice(m[0].length) }
    }
    page.cleanup()
    if (n % 50 === 0) onProgress?.(Math.round(((n - first) / (pdf.numPages - first)) * 100))
  }
  finish()
  return notes
}

export function OsbNote({ book, chapter, verse }) {
  const notes = useNotes()
  const [open, setOpen] = useState(false)
  const text = notes?.[`${book}|${chapter}|${verse}`]
  if (!text) return null
  return (
    <>
      <button onClick={() => setOpen(!open)} aria-label="Study note" style={{ marginLeft: 6, border: 'none', background: 'none', cursor: 'pointer', fontSize: 14 }}>Note</button>
      {open && (
        <div dir="ltr" style={{ margin: '6px 0', padding: 12, borderLeft: '3px solid #B0342C', fontSize: 15, textAlign: 'left', whiteSpace: 'pre-wrap' }}>{text}</div>
      )}
    </>
  )
}

export default function StudyNotesSettings() {
  const notes = useNotes()
  const [status, setStatus] = useState('')

  async function choose(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      setStatus('Opening the book. Keep this screen open.')
      const pdfjs = await loadPdfJs()
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise
      const found = await extractNotes(pdf, (p) => setStatus(`Reading notes: ${p}%. Keep this screen open.`))
      await pdf.destroy()
      await store('readwrite', (s) => s.put(found, 'notes'))
      publish(found)
      setStatus('Done. Look for “Note” beside verses.')
    } catch (err) { setStatus(`Could not load the book: ${err.message}`) }
  }

  async function remove() {
    await store('readwrite', (s) => s.delete('notes'))
    publish(null)
    setStatus('Notes removed from this device.')
  }

  return (
    <div style={{ marginBottom: 24 }}>
      <h3 style={{ fontSize: 18, margin: '0 0 8px' }}>Study notes from your book</h3>
      <p style={{ fontSize: 13 }}>{notes ? 'Notes are loaded on this device.' : 'Choose your PDF. It stays on this device.'}</p>
      <input type="file" accept="application/pdf" onChange={choose} />
      {notes && <button onClick={remove} style={{ padding: '6px 12px', marginTop: 8 }}>Remove notes</button>}
      {status && <p style={{ fontSize: 13 }}>{status}</p>}
    </div>
  )
}
