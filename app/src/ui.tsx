import { useEffect, type ReactNode } from 'react'
import { signOut, useSignedIn } from './weegloo.ts'

export function Logo({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 355 110" className={className} aria-label="Ironside Barber Company" role="img">
      <text x="0" y="74" fontSize="92" fill="#fff" textLength="282" lengthAdjust="spacingAndGlyphs">ironside</text>
      <text x="2" y="104" fontSize="15" fill="#fff" letterSpacing="1">BARBER COMPANY — EST. 2009</text>
      <circle cx="328" cy="40" r="22.75" fill="none" stroke="#fff" strokeWidth="2.5" />
      <text x="328" y="49" fontSize="26" fill="#fff" textAnchor="middle">B</text>
    </svg>
  )
}

export function Header({ onMenu }: { onMenu: () => void }) {
  return (
    <header
      className="rise pointer-events-none fixed top-4 right-4 z-20 flex h-[30px] items-center justify-between text-white mix-blend-exclusion lg:top-8 lg:right-8 lg:w-[330px]"
      style={{ animationDelay: '0.15s' }}
    >
      <a href="#/services" className="pointer-events-auto hidden text-[15px] uppercase lg:inline">Services</a>
      <div className="flex items-center gap-5 lg:gap-[50px]">
        <button onClick={onMenu} aria-label="Open menu" className="pointer-events-auto">
          <svg viewBox="0 0 40 40" className="size-6 lg:size-[30px]" fill="none" stroke="#fff" strokeWidth="2.5">
            <path d="M0 14H40" />
            <path d="M0 26H40" />
          </svg>
        </button>
        <a href="#/book" className="pointer-events-auto text-[13px] uppercase lg:text-[15px]">[ Book ]</a>
      </div>
    </header>
  )
}

const LINKS = [['Home', '#/'], ['Services', '#/services'], ['Barbers', '#/barbers'], ['Book a chair', '#/book'], ['My bookings', '#/bookings'], ['Visit', '#/visit']]

export function SignOutButton({ className = '' }: { className?: string }) {
  return <button onClick={signOut} className={`text-[13px] uppercase underline underline-offset-4 ${className}`}>Sign out</button>
}

export function Menu({ onClose }: { onClose: () => void }) {
  const signedIn = useSignedIn()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div role="dialog" aria-modal="true" aria-label="Menu" className="fade fixed inset-0 z-40 flex flex-col bg-black p-4 text-white lg:p-8">
      <button onClick={onClose} className="self-end text-[13px] uppercase lg:text-[15px]" autoFocus>[ Close ]</button>
      <nav className="mt-auto flex flex-col">
        {LINKS.map(([label, href], i) => (
          <a key={href} href={href} onClick={onClose} className="rise text-[48px] leading-none tracking-[-0.04em] uppercase hover:opacity-50 sm:text-[80px] lg:text-[110px]" style={{ animationDelay: `${i * 0.05}s` }}>
            {label}
          </a>
        ))}
      </nav>
      <div className="mt-10 flex items-center justify-between gap-4">
        <p className="text-[11px] uppercase lg:text-[13px]">14 Foundry Lane · Tue–Sun · Walk-ins welcome</p>
        {signedIn && <button onClick={() => { onClose(); signOut() }} className="text-[13px] uppercase underline underline-offset-4 lg:text-[15px]">Sign out</button>}
      </div>
    </div>
  )
}

export function Page({ title, kicker, children }: { title: string; kicker: string; children: ReactNode }) {
  return (
    <main className="min-h-screen px-4 pt-28 pb-24 lg:px-8 lg:pt-40">
      <p className="rise text-[13px] uppercase">{kicker}</p>
      <h1 className="rise mt-3 text-[56px] leading-[0.9] tracking-[-0.04em] uppercase sm:text-[80px] lg:text-[140px]" style={{ animationDelay: '0.1s' }}>
        {title}
      </h1>
      <div className="mt-12 lg:mt-20">{children}</div>
      <footer className="mt-32 flex justify-between border-t border-black pt-4 text-[11px] uppercase lg:text-[13px]">
        <span>Ironside (R) 2026</span>
        <span>Privacy policy</span>
      </footer>
    </main>
  )
}

export const btn = 'inline-flex h-14 items-center justify-center rounded-full bg-black px-8 text-[15px] uppercase text-white transition-opacity hover:opacity-80 disabled:opacity-25'
