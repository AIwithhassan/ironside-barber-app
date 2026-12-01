import { useEffect, useMemo, useRef, useState } from 'react'
import { buildLayout, colsFor } from './lib.ts'
import { Logo } from './ui.tsx'

const LEFT_VIDEO = '/videos/hero-left.mp4'
const RIGHT_VIDEO = '/videos/hero-right.mp4'
const POSTER = '/images/hero-portrait.jpg'
const IMAGES = [
  'feature-fade', 'work-scissor-cut', 'work-beard-sculpt', 'feature-shave', 'work-taper-lineup',
  'work-skin-fade', 'work-kids-cut', 'work-hot-towel',
].map((n) => `/images/${n}.jpg`)
// Desktop: screens of scrolling the hero stays pinned while the video scrubs. Higher = slower scrub.
const SCRUB_SCREENS = 3
const SYMBOLS = ['8', '$', '^^', '%', '/']
const ease = (delay: number) => ({ animationDelay: `${delay}s` })
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

export default function Home() {
  const [cols, setCols] = useState(() => colsFor(innerWidth))
  const [desktop] = useState(() => matchMedia('(hover: hover) and (pointer: fine)').matches)
  const layout = useMemo(() => buildLayout(IMAGES.length, cols), [cols])
  const el = useRef<Record<string, HTMLElement | null>>({})
  const set = (k: string) => (n: HTMLElement | null) => { el.current[k] = n }

  // Scroll phases: RAF reads scrollY each frame (no scroll listeners), per design.md.
  useEffect(() => {
    const $ = el.current as Record<string, HTMLElement>
    let vh = 0, hold = 0, maxScroll = 0, lastY = -1, lastSym = 0, raf = 0
    let cards: HTMLElement[] = [], tops: number[] = [], heights: number[] = []

    const measure = () => {
      vh = innerHeight
      hold = desktop ? SCRUB_SCREENS * vh : 0 // scrub runs first; the panel waits until the video has finished
      cards = [...$.wrap.querySelectorAll<HTMLElement>('.bp-card')]
      tops = cards.map((c) => c.offsetTop)
      heights = cards.map((c) => c.offsetHeight)
      maxScroll = Math.max(0, $.wrap.scrollHeight - vh)
      $.spacer.style.height = `${hold + vh + maxScroll + 2 * vh}px`
      lastY = -1
    }
    const onResize = () => { setCols(colsFor(innerWidth)); measure() }

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (scrollY === lastY) return
      lastY = scrollY
      const y = Math.max(0, scrollY - hold)
      const panelY = y <= vh ? vh - y : 0
      const inner = y <= vh ? 0 : Math.min(y - vh, maxScroll)
      $.panel.style.transform = `translateY(${panelY}px)`
      $.wrap.style.transform = `translateY(${-inner}px)`
      const offset = panelY - inner
      cards.forEach((c, i) => {
        const top = offset + tops[i], bottom = top + heights[i]
        const s = bottom <= 0 || top >= vh ? 0 : clamp01(Math.min((vh - top) / (vh * 0.6), bottom / (vh * 0.4)))
        c.style.transform = `scale(${s})`
      })
      const p = clamp01((y - vh - maxScroll) / (vh - 100))
      $.overlay.style.opacity = $.footer.style.opacity = String(p)
      $.info.style.transform = `translateY(${-p * (innerWidth >= 1024 ? 166 : 132)}px)`
      $.buy.style.transform = `scale(${p})`
      $.buy.style.pointerEvents = p > 0.9 ? 'auto' : 'none'
      $.canvas.style.visibility = y > vh ? 'hidden' : 'visible'
      $.caption.style.opacity = String(clamp01(1 - y / (vh * 0.5))) // keeps it off the gallery photos
      if (now - lastSym > 80) { lastSym = now; $.symbol.textContent = SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)] }
    }

    measure()
    raf = requestAnimationFrame(tick)
    addEventListener('resize', onResize)
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', onResize) }
  }, [cols, desktop])

  // Hero video. Desktop: scroll scrubs through both clips back to back (frame-by-frame, rewinds on scroll up).
  // Phones/tablets: normal muted playback, the two clips take turns forever, paused while the hero is off screen.
  useEffect(() => {
    const left = el.current.left as HTMLVideoElement, right = el.current.right as HTMLVideoElement
    const cursor = el.current.cursor!
    const onMove = (e: MouseEvent) => { cursor.style.left = `${e.clientX}px`; cursor.style.top = `${e.clientY}px` }
    addEventListener('mousemove', onMove)
    let current = left
    const show = (v: HTMLVideoElement) => {
      current = v
      left.style.display = v === left ? 'block' : 'none'
      right.style.display = v === right ? 'block' : 'none'
    }

    if (desktop) {
      let raf = 0, smooth = 0
      const tick = () => {
        raf = requestAnimationFrame(tick)
        const dl = left.duration, dr = right.duration
        if (!(dl > 0 && dr > 0)) return // metadata not loaded yet: poster shows
        const target = clamp01(scrollY / (SCRUB_SCREENS * innerHeight)) * (dl + dr)
        smooth += (target - smooth) * 0.15 // ease toward the scroll position so wheel steps don't jump
        if (Math.abs(target - smooth) < 0.001) smooth = target
        const v = smooth < dl ? left : right
        const t = v === left ? smooth : Math.min(smooth - dl, dr - 0.04)
        if (v !== current) show(v)
        // Only seek once the previous seek has rendered, or playback jitters.
        if (!v.seeking && Math.abs(v.currentTime - t) > 0.02) v.currentTime = t
      }
      raf = requestAnimationFrame(tick)
      return () => { cancelAnimationFrame(raf); removeEventListener('mousemove', onMove) }
    }

    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => removeEventListener('mousemove', onMove)
    let inView = false
    const play = () => { current.play().catch(() => {}) } // autoplay refused: poster stays visible
    const onEnded = () => { show(current === left ? right : left); current.currentTime = 0; if (inView) play() }
    left.addEventListener('ended', onEnded)
    right.addEventListener('ended', onEnded)
    // The canvas is position:fixed (always "visible" to IntersectionObserver), so watch a 100vh sentinel instead.
    const io = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      if (inView) play(); else current.pause()
    })
    io.observe(el.current.heroSentinel!)
    return () => {
      io.disconnect()
      removeEventListener('mousemove', onMove)
      left.removeEventListener('ended', onEnded); right.removeEventListener('ended', onEnded)
      left.pause(); right.pause()
    }
  }, [desktop])

  return (
    <div id="scroll-spacer" ref={set('spacer')} className="relative bg-white select-none lg:cursor-none" style={{ height: '500vh' }}>
      <div ref={set('heroSentinel')} className="pointer-events-none absolute inset-x-0 top-0 h-screen" aria-hidden />
      <div ref={set('cursor')} className="pointer-events-none fixed z-50 hidden -translate-x-1/2 -translate-y-1/2 mix-blend-exclusion lg:block" style={{ left: -100, top: -100 }} aria-hidden>
        <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
          <circle cx="24" cy="24" r="22.75" stroke="#fff" strokeWidth="2.5" />
          {/* scissors glyph */}
          <g stroke="#fff" strokeWidth="2.5" strokeLinecap="round">
            <circle cx="17" cy="31" r="4" /><circle cx="31" cy="31" r="4" />
            <path d="M19.5 28 31 13M28.5 28 17 13" />
          </g>
        </svg>
      </div>

      <div className="rise pointer-events-none fixed top-4 left-4 z-20 mix-blend-exclusion lg:top-8 lg:left-8" style={ease(0)}>
        <Logo className="w-[124px] sm:w-[266px] lg:w-[355px]" />
      </div>

      <p ref={set('caption')} className="rise pointer-events-none fixed top-[118px] left-4 z-20 w-[calc(100vw-32px)] text-[12px] leading-[1.4] tracking-[-0.04em] text-white mix-blend-exclusion sm:top-[180px] sm:w-[calc(50vw-48px)] lg:top-[244px] lg:left-8 lg:w-[692px]" style={ease(0.3)}>
        Ironside Barber Company. Hard parts, clean fades and hot-towel shaves on Foundry Lane since 2009. Four chairs, no fuss, the kettle's always on.
        Walk in for a chat or book ahead and skip the bench.
      </p>

      <div id="outro-info" ref={set('info')}
        className="fade pointer-events-none fixed right-0 bottom-12 left-0 z-20 flex flex-col items-center text-white mix-blend-exclusion lg:right-8 lg:bottom-20 lg:left-auto lg:w-[330px]" style={ease(0.45)}>
        <div className="mb-3 flex w-[252px] flex-col items-start lg:mb-8 lg:w-full">
          <div className="relative size-5 lg:size-[30px]">
            <svg viewBox="0 0 40 40" className="absolute inset-0 size-full" fill="none"><circle cx="20" cy="20" r="18.75" stroke="#fff" strokeWidth="2.5" /></svg>
            <span id="circle-symbol" ref={set('symbol')} className="absolute inset-0 flex items-center justify-center text-[10px] tracking-[-0.04em] uppercase lg:text-[15px]">8</span>
          </div>
          <p className="mt-2 w-full text-center text-[20px] leading-none tracking-[-0.04em] uppercase lg:text-[30px]">Signature service<br />"The Works"</p>
        </div>
        <p className="text-[60px] leading-none tracking-[-0.04em] lg:text-[80px]">$75,00</p>
      </div>

      <a id="outro-buy" ref={set('buy')} href="#/book?service=works"
        className="pointer-events-none fixed right-4 bottom-[60px] left-4 z-20 flex h-[100px] origin-bottom-right items-center justify-center rounded-[1335px] bg-white mix-blend-exclusion lg:right-8 lg:bottom-8 lg:left-auto lg:h-[174px] lg:w-[330px]"
        style={{ transform: 'scale(0)' }}>
        <span className="text-[72px] tracking-[-0.04em] text-white mix-blend-exclusion lg:text-[110px]">book</span>
      </a>

      <div id="main-canvas" ref={set('canvas')} className="pointer-events-none fixed top-[220px] left-0 z-0 h-[calc(100vh-220px)] w-screen overflow-hidden bg-black bg-cover bg-center lg:inset-0 lg:h-full lg:w-full"
        style={{ backgroundImage: `url(${POSTER})` }}>
        {(['left', 'right'] as const).map((side) => (
          <video key={side} ref={set(side)} src={side === 'left' ? LEFT_VIDEO : RIGHT_VIDEO} poster={POSTER} muted playsInline preload={desktop ? 'auto' : 'metadata'}
            className="absolute inset-0 size-full object-cover" style={{ display: side === 'left' ? 'block' : 'none' }} aria-hidden />
        ))}
        <div className="absolute inset-0 bg-black/50" />
      </div>

      <div id="outro-overlay" ref={set('overlay')} className="pointer-events-none fixed inset-0 z-[12] bg-white" style={{ opacity: 0 }} />

      <div ref={set('panel')} className="fixed inset-0 z-10 overflow-hidden bg-black" style={{ transform: 'translateY(100vh)' }}>
        <div ref={set('wrap')} className="relative w-full pt-[min(400px,40vh)]">
          {layout.map((row, r) => (
            <div key={r} className="grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
              {row.map((img, c) => img < 0 ? <div key={c} className="aspect-[2/3]" /> : (
                <div key={c} className="bp-card aspect-[2/3]" style={{ transform: 'scale(0)', transformOrigin: c < cols / 2 ? 'right bottom' : 'left bottom' }}>
                  <img src={IMAGES[img]} alt="Haircut by Ironside" loading="lazy" decoding="async" className="size-full object-cover" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div id="outro-footer" ref={set('footer')} className="pointer-events-none fixed bottom-6 left-4 z-20 flex w-[calc(100vw-32px)] justify-between text-[11px] tracking-[-0.02em] text-white uppercase mix-blend-exclusion lg:bottom-8 lg:w-auto lg:justify-start lg:gap-20 lg:text-[13px]" style={{ opacity: 0 }}>
        <span>Ironside (R) 2026</span>
        <span>Privacy policy</span>
      </div>
    </div>
  )
}
