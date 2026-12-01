import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { fmtTime, fromKey, nyInstant, nyToday, type Service } from '../lib.ts'
import {
  auth, blockDay, CT, mediaRefer, myEmail, OWNER_EMAIL, patchContent, runScript, unblockDay, upcoming, uploadImage,
  useShop, useSignedIn, type Appointment,
} from '../weegloo.ts'
import { Page, SignOutButton, btn } from '../ui.tsx'

const small = `${btn} !h-10 !px-4 !text-[12px]`
const ghost = `${small} !bg-white !text-black border border-black`
const field = 'w-full border-b border-black bg-transparent py-2 text-[16px] outline-none focus:border-b-2'
const dayLabel = (k: string) => fromKey(k).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-black py-10">
      <h2 className="mb-6 text-[13px] uppercase">{title}</h2>
      {children}
    </section>
  )
}

export default function Portal() {
  const signedIn = useSignedIn()
  const [access, setAccess] = useState<'checking' | 'owner' | 'denied'>('checking')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!signedIn) return
    // Only the owner's account is promoted; everyone else is turned away here and by the role on the server.
    myEmail()
      .then(async (email) => {
        if (email.toLowerCase() !== OWNER_EMAIL) return setAccess('denied')
        await runScript('claim', {})
        setAccess('owner')
      })
      .catch((e) => { setError(e.message); setAccess('denied') })
  }, [signedIn])

  if (!signedIn) {
    return (
      <Page kicker="(06) Back of house" title="Portal">
        <p className="max-w-xl text-[18px] leading-[1.4]">Shop owner sign-in.</p>
        <button className={`${btn} mt-8`} onClick={() => auth.login({ returnTo: '#/portal' })}>Sign in with Google</button>
      </Page>
    )
  }
  if (access !== 'owner') {
    return (
      <Page kicker="(06) Back of house" title="Portal">
        <p className="text-[18px]">{access === 'checking' ? 'Checking access…' : error || 'This page is for the shop owner only.'}</p>
        {access === 'denied' && <div className="mt-6 flex gap-6"><a href="#/" className="underline">Back to the site</a><SignOutButton /></div>}
      </Page>
    )
  }
  return <OwnerPortal />
}

function OwnerPortal() {
  const { shop, error: shopError, reload } = useShop()
  const [list, setList] = useState<Appointment[] | null>(null)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const today = nyToday()

  const load = () => upcoming(today).then(setList, (e) => setErr(e.message))
  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key); setErr(''); setMsg('')
    try { await fn(); setMsg(done) } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong.') }
    setBusy('')
  }

  if (!shop) return <Page kicker="(06) Back of house" title="Portal"><p>{shopError || 'Loading…'}</p></Page>

  const bookings = (list ?? []).filter((a) => a.status !== 'blocked')
  const blocked = (list ?? []).filter((a) => a.status === 'blocked')
  const days = [...new Set(bookings.map((a) => a.day))]
  const barberName = (id: string) => shop.barbers.find((b) => b.sysId === id)?.name ?? ''

  const addDayOff = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const day = String(new FormData(e.currentTarget).get('day') ?? '')
    if (!day || day < today) return setErr('Pick today or a future date.')
    if (blocked.some((b) => b.day === day)) return setErr('That day is already blocked.')
    const clash = bookings.filter((a) => a.day === day).length
    if (clash && !confirm(`${clash} booking(s) already on ${dayLabel(day)}. They stay booked; contact those customers. Block the day anyway?`)) return
    run('dayoff', async () => {
      for (const b of shop.barbers) await blockDay(b.sysId, day, nyInstant(day, 0).toISOString())
      await load()
    }, `${dayLabel(day)} is blocked. Customers can no longer book it.`)
  }

  return (
    <Page kicker="(06) Back of house" title="Portal">
      <SignOutButton className="mb-8 block" />
      {msg && <p role="status" className="mb-6 border border-black p-4">{msg}</p>}
      {err && <p role="alert" className="mb-6 text-[14px] text-[#b91c1c]">{err}</p>}

      <Section title={`Appointments — today and upcoming (New York time)`}>
        {!list ? <p>Loading…</p> : !days.length ? <p>No upcoming bookings.</p> : days.map((d) => (
          <div key={d} className="mb-8">
            <h3 className="mb-2 text-[22px] tracking-[-0.04em] uppercase">{d === today ? `Today · ${dayLabel(d)}` : dayLabel(d)}</h3>
            <ul className="border-t border-black">
              {bookings.filter((a) => a.day === d).map((a) => (
                <li key={a.slotId} className="grid gap-1 border-b border-black py-3 text-[14px] sm:grid-cols-[90px_1fr_auto] sm:items-baseline">
                  <span className="text-[18px]">{fmtTime(a.startMin)}</span>
                  <span>
                    <strong>{a.customer ?? '—'}</strong> · {a.service} {barberName(a.barberId) && `· ${barberName(a.barberId)}`}
                    <br /><span className="opacity-70">{a.phone} · {a.email}{a.notes ? ` · “${a.notes}”` : ''}</span>
                  </span>
                  <span className="text-[12px] uppercase">{a.status === 'held' ? 'Awaiting payment' : 'Paid'}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <button className={ghost} onClick={load}>Refresh</button>
      </Section>

      <Section title="Days off">
        <form onSubmit={addDayOff} className="flex flex-wrap items-end gap-4">
          <label><span className="text-[12px] uppercase">Day</span>
            <input type="date" name="day" min={today} required className={field} /></label>
          <button className={small} disabled={busy === 'dayoff'}>{busy === 'dayoff' ? 'Blocking…' : 'Block day'}</button>
        </form>
        <ul className="mt-6">
          {[...new Set(blocked.map((b) => b.day))].map((d) => (
            <li key={d} className="flex items-center justify-between border-b border-black py-3">
              <span>{dayLabel(d)}</span>
              <button className={ghost} disabled={busy === d} onClick={() => run(d, async () => {
                for (const b of blocked.filter((x) => x.day === d)) await unblockDay(b.slotId)
                await load()
              }, `${dayLabel(d)} is open for bookings again.`)}>{busy === d ? 'Unblocking…' : 'Unblock'}</button>
            </li>
          ))}
          {!blocked.length && <li className="text-[14px] opacity-60">No days off planned.</li>}
        </ul>
      </Section>

      <Section title="Services & prices">
        <div className="grid gap-6">
          {shop.services.map((s) => <ServiceEditor key={s.sysId} s={s} busy={busy === s.sysId}
            onSave={(fields) => run(s.sysId, async () => { await patchContent(CT.service, s.sysId, fields); reload() }, `${s.name} saved.`)}
            onPhoto={(file) => run(s.sysId, async () => {
              await patchContent(CT.service, s.sysId, { photo: mediaRefer(await uploadImage(file)) }); reload()
            }, `New photo for ${s.name} is live.`)} />)}
        </div>
      </Section>

      <Section title="Barber photo">
        {shop.barbers.map((b) => (
          <div key={b.sysId} className="flex flex-wrap items-center gap-6">
            {b.photo ? <img src={b.photo} alt={b.name} className="h-32 w-28 object-cover" /> : <div className="flex h-32 w-28 items-center justify-center bg-black text-white">No photo</div>}
            <div>
              <p className="text-[22px] uppercase">{b.name}</p>
              <PhotoInput busy={busy === `p-${b.sysId}`} onFile={(f) => run(`p-${b.sysId}`, async () => {
                await patchContent(CT.barber, b.sysId, { picture: mediaRefer(await uploadImage(f)) }); reload()
              }, `New photo for ${b.name} is live.`)} />
            </div>
          </div>
        ))}
      </Section>
    </Page>
  )
}

function PhotoInput({ busy, onFile }: { busy: boolean; onFile: (f: File) => void }) {
  return (
    <label className={`${ghost} mt-2 cursor-pointer ${busy ? 'opacity-40' : ''}`}>
      {busy ? 'Uploading…' : 'Upload new photo'}
      <input type="file" accept="image/*" className="sr-only" disabled={busy}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />
    </label>
  )
}

function ServiceEditor({ s, busy, onSave, onPhoto }: { s: Service; busy: boolean; onSave: (f: Record<string, unknown>) => void; onPhoto: (f: File) => void }) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    const price = Math.round(Number(f.price) * 100), duration = Number(f.duration)
    if (!f.name.trim() || !(price >= 50) || !(duration >= 5 && duration <= 240 && duration % 5 === 0)) return alert('Check the name, price (at least $0.50) and length (5–240 min, in 5s).')
    onSave({ name: f.name.trim(), priceMinor: price, durationMin: duration, blurb: f.blurb.trim() })
  }
  return (
    <form onSubmit={submit} className="grid gap-4 border border-black p-4 sm:grid-cols-[120px_1fr]">
      <div>
        {s.image ? <img src={s.image} alt="" className="aspect-[4/5] w-full object-cover" /> : <div className="aspect-[4/5] w-full bg-black" />}
        <PhotoInput busy={busy} onFile={onPhoto} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="sm:col-span-3"><span className="text-[11px] uppercase">Name</span>
          <input name="name" defaultValue={s.name} maxLength={64} required className={field} /></label>
        <label><span className="text-[11px] uppercase">Price ($)</span>
          <input name="price" type="number" step="0.01" min="0.5" defaultValue={s.price} required className={field} /></label>
        <label><span className="text-[11px] uppercase">Length (min)</span>
          <input name="duration" type="number" step="5" min="5" max="240" defaultValue={s.duration} required className={field} /></label>
        <label className="sm:col-span-3"><span className="text-[11px] uppercase">Description</span>
          <textarea name="blurb" rows={2} maxLength={500} defaultValue={s.blurb} className={field} /></label>
        <button className={`${small} sm:col-span-3 justify-self-start`} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}
