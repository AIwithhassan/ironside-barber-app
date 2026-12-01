import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { dayKey, fmtTime, fromKey, nextDays, nyInstant, slotsFor, type Taken } from '../lib.ts'
import { auth, runScript, ScriptError, takenSlots, useShop, useSignedIn } from '../weegloo.ts'
import { Page, btn } from '../ui.tsx'

const chip = (on: boolean) =>
  `rounded-full border border-black px-4 py-2.5 text-[13px] uppercase transition-colors disabled:border-black/15 disabled:text-black/25 disabled:line-through ${on ? 'bg-black text-white' : 'hover:bg-black/5'}`
const field = 'w-full border-b border-black bg-transparent py-3 text-[18px] outline-none placeholder:text-black/30 focus:border-b-2'

// Selection + form survive the Google sign-in round trip.
const PENDING = 'ironside:pendingBooking'
type Pending = { serviceId: string; barberId: string; day: string; minutes: number | null; form: Record<string, string> }
function readPending(): Pending | null {
  try { return JSON.parse(sessionStorage.getItem(PENDING) ?? 'null') } catch { return null }
}

function Step({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <section className="rise border-t border-black py-8">
      <h2 className="mb-6 text-[13px] uppercase"><span className="opacity-50">({n})</span> {title}</h2>
      {children}
    </section>
  )
}

export default function Book({ params }: { params: URLSearchParams }) {
  const { shop, error: shopError } = useShop()
  const signedIn = useSignedIn()
  const [pending] = useState(() => (params.size ? null : readPending()))
  const [serviceId, setServiceId] = useState(params.get('service') ?? pending?.serviceId ?? '')
  const [barberId, setBarberId] = useState(params.get('barber') ?? pending?.barberId ?? '')
  const [day, setDay] = useState(pending?.day ?? '')
  const [minutes, setMinutes] = useState<number | null>(pending?.minutes ?? null)
  const [taken, setTaken] = useState<Taken[] | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!day) return
    let live = true
    setTaken(null)
    takenSlots(day).then((t) => live && setTaken(t), (e) => live && setError(e.message))
    return () => { live = false }
  }, [day, refresh])

  if (!shop) return <Page kicker="(04) Reserve a chair" title="Book"><p className="text-[14px]">{shopError || 'Loading…'}</p></Page>

  const service = shop.services.find((s) => s.id === serviceId)
  const days = nextDays(14)
  const barberIds = barberId === 'any' ? shop.barbers.map((b) => b.sysId) : shop.barbers.filter((b) => b.id === barberId).map((b) => b.sysId)
  const slots = service && barberIds.length && day && taken ? slotsFor(fromKey(day), shop.hours, barberIds, service.duration, taken) : []
  const slot = slots.find((s) => s.minutes === minutes && s.barberId) // stale picks drop out when inputs change
  const assigned = shop.barbers.find((b) => b.sysId === slot?.barberId)
  const date = day ? fromKey(day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) : ''

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!service || !slot) return
    const form = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    if (!signedIn) {
      sessionStorage.setItem(PENDING, JSON.stringify({ serviceId, barberId, day, minutes, form } satisfies Pending))
      await auth.login({ returnTo: '#/book' })
      return
    }
    setBusy(true)
    setError('')
    try {
      const r = await runScript('hold', {
        orderId: crypto.randomUUID(),
        serviceId: service.sysId,
        barberId: slot.barberId,
        day,
        startMin: slot.minutes,
        startAt: nyInstant(day, slot.minutes).toISOString(),
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        ...(form.notes?.trim() ? { notes: form.notes.trim() } : {}),
      })
      sessionStorage.removeItem(PENDING)
      location.href = r.url // Stripe Checkout; it returns to /?order=…
    } catch (err) {
      setBusy(false)
      setError(err instanceof Error ? err.message : 'Something went wrong.')
      if (err instanceof ScriptError && err.status === 409) { setMinutes(null); setRefresh((n) => n + 1) }
    }
  }

  return (
    <Page kicker="(04) Reserve a chair" title="Book">
      <div className="grid gap-12 lg:grid-cols-[1fr_330px]">
        <div>
          <Step n="1" title="Pick a service">
            <div className="flex flex-wrap gap-2">
              {shop.services.map((s) => (
                <button key={s.id} className={chip(s.id === serviceId)} onClick={() => setServiceId(s.id)} aria-pressed={s.id === serviceId}>
                  {s.name} · ${s.price}
                </button>
              ))}
            </div>
          </Step>

          {service && (
            <Step n="2" title="Pick a barber">
              <div className="flex flex-wrap gap-2">
                {(shop.barbers.length > 1 ? [{ id: 'any', name: 'Whoever is free' }, ...shop.barbers] : shop.barbers).map((b) => (
                  <button key={b.id} className={chip(b.id === barberId)} onClick={() => setBarberId(b.id)} aria-pressed={b.id === barberId}>{b.name}</button>
                ))}
              </div>
            </Step>
          )}

          {service && barberId && (
            <Step n="3" title="Pick a day and time (New York time)">
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 lg:mx-0 lg:flex-wrap lg:px-0">
                {days.map((d) => {
                  const k = dayKey(d)
                  return (
                    <button key={k} disabled={!shop.hours[d.getDay()]} onClick={() => setDay(k)} aria-pressed={k === day}
                      className={`${chip(k === day)} shrink-0 !rounded-2xl !px-3 text-center leading-tight`}>
                      {d.toLocaleDateString(undefined, { weekday: 'short' })}<br /><span className="text-[20px]">{d.getDate()}</span>
                    </button>
                  )
                })}
              </div>
              {day && (
                !taken ? <p className="mt-6 text-[14px]">Checking availability…</p>
                : slots.some((s) => s.barberId)
                  ? <div className="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
                      {slots.map((s) => (
                        <button key={s.minutes} disabled={!s.barberId} onClick={() => setMinutes(s.minutes)} aria-pressed={s === slot} className={chip(s === slot)}>
                          {fmtTime(s.minutes)}
                        </button>
                      ))}
                    </div>
                  : <p className="mt-6 text-[14px]">Fully booked or closed for this service. Try another day or barber.</p>
              )}
            </Step>
          )}

          {slot && (
            <Step n="4" title="Your details">
              <form onSubmit={submit} className="grid gap-6 sm:grid-cols-2">
                <label className="sm:col-span-2"><span className="text-[12px] uppercase">Name</span>
                  <input name="name" required autoComplete="name" maxLength={64} defaultValue={pending?.form.name} className={field} placeholder="Jamie Fraser" /></label>
                <label><span className="text-[12px] uppercase">Phone</span>
                  <input name="phone" required type="tel" autoComplete="tel" pattern="[0-9 +()\-]{7,20}" title="7–20 digits, spaces, + ( ) -" defaultValue={pending?.form.phone} className={field} placeholder="(555) 010-0000" /></label>
                <label><span className="text-[12px] uppercase">Email</span>
                  <input name="email" required type="email" autoComplete="email" maxLength={254} defaultValue={pending?.form.email} className={field} placeholder="you@example.com" /></label>
                <label className="sm:col-span-2"><span className="text-[12px] uppercase">Notes for your barber (optional)</span>
                  <textarea name="notes" rows={2} maxLength={300} defaultValue={pending?.form.notes} className={field} placeholder="Grade 2 on the sides, keep the length on top" /></label>
                <aside role="note" className="sm:col-span-2 border border-[#b45309] bg-[#fef3c7] p-4 text-[13px] leading-[1.5] text-black">
                  <strong className="uppercase">Test mode — you will not be charged.</strong><br />
                  Card <code>4242 4242 4242 4242</code> · any future expiry (e.g. <code>12/34</code>) · any 3-digit CVC.
                </aside>
                <div className="sm:col-span-2 flex flex-wrap items-center gap-4">
                  <button className={btn} disabled={busy}>{busy ? 'Holding…' : signedIn ? `Hold & pay $${service!.price}` : 'Sign in with Google to continue'}</button>
                  <span className="text-[12px] uppercase opacity-60">Slot is held for 10 minutes while you pay</span>
                </div>
                {error && <p role="alert" className="sm:col-span-2 text-[14px] text-[#b91c1c]">{error}</p>}
              </form>
            </Step>
          )}
        </div>

        <aside className="h-fit border border-black p-6 lg:sticky lg:top-28">
          <p className="text-[13px] uppercase">Summary</p>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[14px]">
            <dt className="opacity-50">Service</dt><dd className="text-right">{service?.name ?? '—'}</dd>
            <dt className="opacity-50">Barber</dt><dd className="text-right">{assigned?.name ?? shop.barbers.find((b) => b.id === barberId)?.name ?? (barberId ? 'Whoever is free' : '—')}</dd>
            <dt className="opacity-50">When</dt><dd className="text-right">{slot ? `${date}, ${fmtTime(slot.minutes)} ET` : '—'}</dd>
            <dt className="opacity-50">Length</dt><dd className="text-right">{service ? `${service.duration} min` : '—'}</dd>
          </dl>
          <p className="mt-6 text-[60px] leading-none tracking-[-0.04em]">${service?.price ?? 0}</p>
          <p className="mt-2 text-[12px] uppercase opacity-50">Paid online. Free cancellation up to 24h before.</p>
        </aside>
      </div>
    </Page>
  )
}
