'use client'
import { useEffect, useRef, useState } from 'react'

// Reads the open chapter aloud with the phone's built-in voice.
export default function Listen({ verses, lang }) {
  const [state, setState] = useState('idle') // idle | playing | paused
  const [rate, setRate] = useState(1)
  const run = useRef(0)
  const [voices, setVoices] = useState([])
  const [pick, setPick] = useState('')
  const tag = lang === 'ar' ? 'ar' : 'en'

  useEffect(() => {
    const synth = window.speechSynthesis
    if (!synth) return
    const load = () => setVoices(synth.getVoices())
    load()
    synth.addEventListener?.('voiceschanged', load)
    return () => synth.removeEventListener?.('voiceschanged', load)
  }, [])

  const OUT = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|fred|good news|jester|junior|organ|ralph|superstar|trinoids|whisper|wobble|zarvox|kathy)\b/i
  const BEST = ['joelle', 'evan', 'ava', 'eva', 'samantha', 'daniel', 'karen', 'moira', 'tessa', 'rishi']
  const rank = (v) => { const k = BEST.findIndex((n) => v.name.toLowerCase().startsWith(n)); return /premium/i.test(v.name) ? -2 : /enhanced|siri/i.test(v.name) ? -1 : k < 0 ? 99 : k }
  const all = voices.filter((v) => v.lang.toLowerCase().startsWith(tag) && !OUT.test(v.name))
  const choices = [...all].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
  const chosen = choices.find((v) => v.voiceURI === (pick || localStorage.getItem('fb-voice-' + tag))) || choices[0]

  const stop = () => { run.current++; window.speechSynthesis?.cancel(); setState('idle') }
  useEffect(() => stop, [])
  useEffect(() => { if (state !== 'idle') stop() }, [verses])

  if (typeof window !== 'undefined' && !window.speechSynthesis) return null
  if (!verses?.length) return null

  function play() {
    const synth = window.speechSynthesis
    synth.cancel()
    const id = ++run.current
    const voice = chosen
    const next = (i) => {
      if (id !== run.current) return
      if (i >= verses.length) { setState('idle'); return }
      const u = new SpeechSynthesisUtterance(verses[i].t)
      u.lang = voice?.lang || (tag === 'ar' ? 'ar-SA' : 'en-US')
      if (voice) u.voice = voice
      u.rate = rate
      u.onend = () => next(i + 1)
      u.onerror = () => { if (id === run.current) setState('idle') }
      synth.speak(u)
    }
    setState('playing')
    next(0)
  }

  function pauseResume() {
    const synth = window.speechSynthesis
    if (state === 'playing') { synth.pause(); setState('paused') } else { synth.resume(); setState('playing') }
  }

  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
      {state === 'idle'
        ? <button onClick={play} style={{ fontSize: 12, cursor: 'pointer' }}>🔊 Listen</button>
        : <>
            <button onClick={pauseResume} style={{ fontSize: 12, cursor: 'pointer' }}>{state === 'playing' ? '⏸ Pause' : '▶ Resume'}</button>
            <button onClick={stop} style={{ fontSize: 12, cursor: 'pointer' }}>■ Stop</button>
          </>}
      {choices.length > 1 && (
        <select value={chosen?.voiceURI || ''} aria-label="Voice" style={{ fontSize: 12, maxWidth: 130 }}
          onChange={(e) => { setPick(e.target.value); localStorage.setItem('fb-voice-' + tag, e.target.value); if (state !== 'idle') stop() }}>
          {choices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}
        </select>
      )}
      <select value={rate} onChange={(e) => setRate(Number(e.target.value))} style={{ fontSize: 12 }} aria-label="Speed">
        <option value={0.8}>Slower</option><option value={1}>Normal</option><option value={1.2}>Faster</option>
      </select>
    </span>
  )
}
