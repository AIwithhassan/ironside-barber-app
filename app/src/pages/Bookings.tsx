import { useEffect, useState } from 'react'
import { auth, myBookings, runScript, useShop, useSignedIn, type MyBooking } from '../weegloo.ts'
import { Page, SignOutButton, btn } from '../ui.tsx'
import { TZ } from '../lib.ts'

const DAY_MS = 86_400_000

function resultMessage(r: { status: string; refunded?: boolean }) {
  if (r.status === 'confirmed') return "Payment received. You're booked."
  if (r.status === 'held') return 'Payment is still processing. Refresh in a minute.'
  if (r.status === 'cancelled') return 'Hold released. Nothing was charged.'
  if (r.status === 'expired') return r.refunded
    ? 'Your 10-minute hold ran out before payment finished, so the payment was refunded.'
    : 'Your 10-minute hold ran out. Book again to pick a time.'
  return ''
}

const label: Record<MyBooking['status'], string> = { held: 'Awaiting payment', confirmed: 'Confirmed', cancelled: 'Cancelled', expired: 'Expired' }

export default function Bookings({ params }: { params: URLSearchParams }) {
  const signedIn = useSignedIn()
  const { shop } = useShop()
  const [list, setList] = useState<MyBooking[] | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  const load = () => myBookings().then(setList, (e) => setError(e.message))

  useEffect(() => {
    if (!signedIn) return
    const order = params.get('order')
    ;(async () => {
      if (order) {
        // Back from Stripe: success → confirm, cancel → release the hold.
        try { setMessage(resultMessage(await runScript(params.has('cancelled') ? 'cancel' : 'confirm', { orderId: order }))) }
        catch (e) { setError(e instanceof Error ? e.message : 'Could not check the payment.') }
        history.replaceState(null, '', '/#/bookings')
      }
      await load()
    })()
  }, [signedIn]) // eslint-disable-line react-hooks/exhaustive-deps

  const cancel = async (b: MyBooking) => {
    if (!confirm(b.status === 'confirmed' ? `Cancel ${b.serviceName} and refund $${b.amount}?` : 'Release this hold?')) return
    setBusy(b.orderId)
    setError('')
    try { setMessage(resultMessage(await runScript('cancel', { orderId: b.orderId }))); await load() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not cancel.') }
    setBusy('')
  }

  if (!signedIn) {
    return (
      <Page kicker="(05) Your chair" title="Bookings">
        <p className="max-w-xl text-[18px] leading-[1.4]">Sign in to see, pay for or cancel your bookings.</p>
        <button className={`${btn} mt-8`} onClick={() => auth.login({ returnTo: location.hash })}>Sign in with Google</button>
      </Page>
    )
  }

  const barberName = (id: string) => shop?.barbers.find((b) => b.sysId === id)?.name ?? ''

  return (
    <Page kicker="(05) Your chair" title="Bookings">
      <SignOutButton className="mb-8 block" />
      {message && <p role="status" className="mb-8 border border-black p-4 text-[16px]">{message}</p>}
      {error && <p role="alert" className="mb-8 text-[14px] text-[#b91c1c]">{error}</p>}
      {!list ? <p className="text-[14px]">Loading…</p>
        : !list.length ? <p className="text-[18px]">No bookings yet. <a href="#/book" className="underline">Book a chair</a>.</p>
        : <ul className="border-t border-black">
            {list.map((b) => {
              const start = new Date(b.startAt)
              const canCancel = b.status === 'held' || (b.status === 'confirmed' && start.getTime() - Date.now() > DAY_MS)
              return (
                <li key={b.orderId} className="grid gap-3 border-b border-black py-6 sm:grid-cols-[1fr_auto] sm:items-center">
                  <div>
                    <p className="text-[12px] uppercase opacity-60">{label[b.status]}
                      {b.status === 'held' && ` · hold ends ${new Date(b.holdUntil).toLocaleTimeString([], { timeZone: TZ, hour: '2-digit', minute: '2-digit' })} ET`}</p>
                    <h2 className="mt-1 text-[28px] leading-none tracking-[-0.04em] uppercase">{b.serviceName}</h2>
                    <p className="mt-2 text-[14px]">
                      {start.toLocaleString(undefined, { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} ET
                      {barberName(b.barberId) && ` · ${barberName(b.barberId)}`} · ${b.amount}
                    </p>
                  </div>
                  {canCancel
                    ? <button className={`${btn} !h-11 !bg-white !px-5 !text-[13px] !text-black border border-black`} disabled={busy === b.orderId} onClick={() => cancel(b)}>
                        {busy === b.orderId ? 'Cancelling…' : b.status === 'held' ? 'Release hold' : 'Cancel & refund'}
                      </button>
                    : b.status === 'confirmed' && <p className="text-[12px] uppercase opacity-60">Cancellation closed (under 24h)</p>}
                </li>
              )
            })}
          </ul>}
    </Page>
  )
}
