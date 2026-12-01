// All Weegloo access: public reads (CDA), customer sign-in (ServiceLogin), booking scripts, own bookings (ACDA).
import WeeglooServiceLogin from 'weegloo-service-user'
import { useEffect, useState } from 'react'
import type { Barber, Hours, Service, Taken } from './lib.ts'

export const SPACE_ID = 'wZUvMgaw'
// Delivery token bound to the read-only "Public site read" role (services, barbers, hours, slots). Safe in the browser.
const DELIVERY_TOKEN =
  'DVRATBOd3NYlHkEPiRTUNOWeY19v1U4Fn23ETm58nAVILKp7fipIIgMM3QqW2LYBu0FPsHgGq4aBDvWRxrJindA44He47LdNyWcQFokrDTnUsRfzYUELU2B2NbpxW7dVZKU1zQdMUe274sx4NDMSPyIwFv3aiSylach6czdhHFkq0O6ca'
export const CT = {
  service: '3trmXRLXIdDVv8MeqAdGfTBKArXwZ2',
  barber: '3trmXRLXIdDVv8MeqAdGfTBhwPHfoS',
  hours: '3trmXRLXIdDVv8MeqAdGfTC4x16bJT',
  slot: '3trmXRLXIdDVv8MeqAdGfU5XyuHLdq',
  booking: '3trmXRLXIdDVv8MeqAdGfUmCK2HEW3',
}
const SCRIPT = {
  claim: '3trmXRLXIdDVv8MeqAdGhE0VhSDFnL',
  hold: '3trmXRLXIdDVv8MeqAdGfX1HJouehy',
  confirm: '3trmXRLXIdDVv8MeqAdGfY95w2crAX',
  cancel: '3trmXRLXIdDVv8MeqAdGfY9Tsb15xC',
}

export const auth = WeeglooServiceLogin.init({ spaceId: SPACE_ID, provider: 'google' })

// Revokes the refresh token server-side, clears local tokens, then goes home.
export async function signOut() {
  try { await auth.logout() } catch { /* tokens are cleared locally either way */ }
  sessionStorage.removeItem('ironside:pendingBooking')
  location.hash = '#/'
}

export function useSignedIn() {
  const [signedIn, setSignedIn] = useState(auth.isLoggedIn())
  useEffect(() => auth.onChange(() => setSignedIn(auth.isLoggedIn())), [])
  return signedIn
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Item = { sys: { id: string; createdAt?: string }; fields: Record<string, any> }

async function cdaGet(ct: string, query: Record<string, string>, headers: Record<string, string> = {}) {
  const qs = new URLSearchParams({ limit: '100', ...query })
  const res = await fetch(`https://cda.weegloo.com/v1/spaces/${SPACE_ID}/content-types/${ct}/contents?${qs}`, {
    headers: { Authorization: `Bearer ${DELIVERY_TOKEN}`, ...headers },
  })
  if (!res.ok) throw new Error(`Could not load shop data (${res.status})`)
  return res.json()
}
const cdaList = async (ct: string, query: Record<string, string>, headers: Record<string, string> = {}): Promise<Item[]> =>
  (await cdaGet(ct, query, headers)).items

// Uploaded photos (Refer -> Media) resolve via include; 640px preset instead of the original.
function mediaUrls(data: { include?: { Media?: Item[] } }) {
  return new Map((data.include?.Media ?? []).map((m) => [m.sys.id, m.fields.file?.url ? `${m.fields.file.url}/style8` : '']))
}

export type Shop = { services: Service[]; barbers: Barber[]; hours: Hours }

async function loadShop(): Promise<Shop> {
  const withMedia = { select: 'sys.id,sys.createdAt,fields', include: '1', includeTypes: 'Media' }
  const [sd, bd, h] = await Promise.all([
    cdaGet(CT.service, withMedia),
    cdaGet(CT.barber, withMedia),
    cdaList(CT.hours, { select: 'sys.id,sys.createdAt,fields' }),
  ])
  const media = new Map([...mediaUrls(sd), ...mediaUrls(bd)])
  const s: Item[] = sd.items, b: Item[] = bd.items
  const byPos = (a: Item, z: Item) => (a.fields.position ?? 0) - (z.fields.position ?? 0)
  const hours: Hours = Array(7).fill(null)
  for (const { fields: f } of h) hours[f.weekday] = f.closed ? null : [f.opensMin, f.closesMin]
  return {
    services: s.sort(byPos).map(({ sys, fields: f }) => ({
      id: f.slug, sysId: sys.id, name: f.name, category: f.category, price: f.priceMinor / 100,
      duration: f.durationMin, blurb: f.blurb ?? '', image: media.get(f.photo?.sys.id) || f.image || '',
    })),
    barbers: b.sort(byPos).map(({ sys, fields: f }) => ({
      id: f.slug, sysId: sys.id, name: f.name, role: f.role ?? '', specialty: f.specialty ?? '', bio: f.bio ?? '', photo: media.get(f.picture?.sys.id) || f.photo,
    })),
    hours,
  }
}

let shopPromise: Promise<Shop> | null = null
export function useShop() {
  const [shop, setShop] = useState<Shop | null>(null)
  const [error, setError] = useState('')
  const [n, setN] = useState(0)
  useEffect(() => {
    shopPromise ??= loadShop()
    shopPromise.then(setShop, (e) => { shopPromise = null; setError(e.message) })
  }, [n])
  // after an owner edit: drop the cache and load again
  const reload = () => { shopPromise = null; setN((x) => x + 1) }
  return { shop, error, reload }
}

// Active (held or confirmed) slots for one day, all barbers. Expired holds drop out via blockedUntil.
export async function takenSlots(day: string): Promise<Taken[]> {
  const items = await cdaList(
    CT.slot,
    {
      'fields.day.en-US[eq]': day,
      'fields.blockedUntil.en-US[gt]': new Date().toISOString(),
      select: 'sys.id,sys.createdAt,fields.barber,fields.startMin,fields.endMin',
    },
    { 'X-Weegloo-Advanced-Search': 'true' },
  )
  return items.map(({ fields: f }) => ({ barberId: f.barber.sys.id, startMin: f.startMin, endMin: f.endMin }))
}

export class ScriptError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

export async function runScript(name: keyof typeof SCRIPT, payload: object) {
  const res = await auth.fetch(`https://script.weegloo.com/v1/spaces/${SPACE_ID}/scripts/${SCRIPT[name]}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const body = await res.json().catch(() => ({}))
  const status = body.statusCode ?? res.status
  if (!res.ok || status >= 400 || body.error) {
    throw new ScriptError(body.error?.error ?? body.reason ?? `Request failed (${status})`, status)
  }
  return body.return
}

export type MyBooking = {
  orderId: string; serviceName: string; barberId: string; amount: number
  startAt: string; status: 'held' | 'confirmed' | 'cancelled' | 'expired'; holdUntil: string
}

export async function myBookings(): Promise<MyBooking[]> {
  const qs = new URLSearchParams({
    include: '1', includeTypes: 'Content', limit: '50', order: '-sys.createdAt',
    select: 'sys.id,sys.createdAt,fields.orderId,fields.slot,fields.service,fields.amountMinor',
  })
  const res = await auth.fetch(`https://acda.weegloo.com/v1/spaces/${SPACE_ID}/content-types/${CT.booking}/contents?${qs}`)
  if (!res.ok) throw new Error(`Could not load your bookings (${res.status})`)
  const data = await res.json()
  const inc = new Map<string, Item>((data.include?.Content ?? []).map((c: Item) => [c.sys.id, c]))
  return (data.items as Item[]).map(({ fields: f }) => {
    const slot = inc.get(f.slot?.sys.id)?.fields ?? {}
    const svc = inc.get(f.service?.sys.id)?.fields ?? {}
    const held = slot.status === 'held'
    return {
      orderId: f.orderId, serviceName: svc.name ?? 'Service', barberId: slot.barber?.sys.id ?? '',
      amount: f.amountMinor / 100, startAt: slot.startAt, holdUntil: slot.blockedUntil,
      status: held && Date.parse(slot.blockedUntil) < Date.now() ? 'expired' : slot.status ?? 'expired',
    }
  })
}

// ---- Owner portal -------------------------------------------------------
// The portal UI is only shown to this account; the real gate is the Owner ServiceUserRole,
// which the claim-owner script assigns to this email only.
export const OWNER_EMAIL = 'ai.with.hassan@gmail.com'

async function ok(res: Response, what: string) {
  if (!res.ok) throw new Error(`${what} failed (${res.status})`)
  return res.status === 204 ? null : res.json()
}

export async function myEmail(): Promise<string> {
  return (await ok(await auth.fetch('https://acma.weegloo.com/v1/me'), 'Loading your account')).sys?.email ?? ''
}

const acmaContents = (ct: string) => `https://acma.weegloo.com/v1/spaces/${SPACE_ID}/content-types/${ct}/contents`
const refer = (id: string, targetType = 'Content') => ({ sys: { type: 'Refer', id, targetType } })

// Partial edit; ACMA publishes on save. `add` on /fields/x also replaces an existing value.
export async function patchContent(ct: string, id: string, fields: Record<string, unknown>) {
  const ops = Object.entries(fields).map(([k, v]) => ({ op: 'add', path: `/fields/${k}`, value: { 'en-US': v } }))
  await ok(await auth.fetch(`${acmaContents(ct)}/${id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json-patch+json' }, body: JSON.stringify(ops),
  }), 'Saving')
}
export const mediaRefer = (id: string) => refer(id, 'Media')

const MAX_UPLOAD = 20 * 1024 * 1024 // shortcut: fixed client cap; the plan's real cap may differ.
// Upload -> ACMA Media -> wait until processed & published, then return the Media id.
export async function uploadImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file.')
  if (file.size > MAX_UPLOAD) throw new Error('That photo is too large. Please pick one under 20 MB.')
  const form = new FormData()
  form.append('file', file)
  const up = await auth.fetch(`https://upload.weegloo.com/v1/spaces/${SPACE_ID}/uploads/multipart`, { method: 'POST', body: form })
  if (up.status === 429) throw new Error('That photo is too large. Please pick a smaller one.')
  const upload = await ok(up, 'Uploading')
  const media = await ok(await auth.fetch(`https://acma.weegloo.com/v1/spaces/${SPACE_ID}/medias`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { title: { 'en-US': file.name.slice(0, 60) }, file: { 'en-US': {
      fileName: file.name, contentType: file.type, upload: refer(upload.sys.id, 'Upload') } } } }),
  }), 'Saving the photo')
  for (let i = 0, wait = 800; i < 8; i++, wait = Math.min(wait * 1.6, 5000)) {
    await new Promise((r) => setTimeout(r, wait))
    const m = await ok(await auth.fetch(`https://acma.weegloo.com/v1/spaces/${SPACE_ID}/medias/${media.sys.id}`), 'Checking the photo')
    const state = m.fields?.file?.['en-US']?.state
    if (state === 'FAILED') throw new Error('The photo could not be processed. Try another file.')
    if (m.sys.status === 'Published' && !state) return media.sys.id
  }
  throw new Error('The photo is still processing. Try again in a minute.')
}

export const FOREVER = '2999-12-31T00:00:00.000Z'
export async function blockDay(barberId: string, day: string, startAt: string) {
  await ok(await auth.fetch(acmaContents(CT.slot), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: {
      barber: { 'en-US': refer(barberId) }, day: { 'en-US': day }, startMin: { 'en-US': 0 }, endMin: { 'en-US': 1440 },
      startAt: { 'en-US': startAt }, blockedUntil: { 'en-US': FOREVER }, status: { 'en-US': 'blocked' },
    } }),
  }), 'Blocking the day')
}
export async function unblockDay(slotId: string) {
  await ok(await auth.fetch(`${acmaContents(CT.slot)}/${slotId}`, { method: 'DELETE' }), 'Unblocking the day')
}

export type Appointment = {
  slotId: string; day: string; startAt: string; startMin: number; barberId: string
  status: 'held' | 'confirmed' | 'blocked'; customer?: string; phone?: string; email?: string; notes?: string; service?: string
}
// Today's and upcoming active slots (held / confirmed / blocked) with their bookings.
export async function upcoming(fromDay: string): Promise<Appointment[]> {
  const acda = `https://acda.weegloo.com/v1/spaces/${SPACE_ID}/content-types`
  const adv = { headers: { 'X-Weegloo-Advanced-Search': 'true' } }
  const sq = new URLSearchParams({
    limit: '100', order: 'fields.startAt.en-US', 'fields.day.en-US[gte]': fromDay,
    'fields.blockedUntil.en-US[gt]': new Date().toISOString(),
    select: 'sys.id,fields.day,fields.startAt,fields.startMin,fields.barber,fields.status',
  })
  const slots: Item[] = (await ok(await auth.fetch(`${acda}/${CT.slot}/contents?${sq}`, adv), 'Loading appointments')).items
  const ids = slots.filter((x) => x.fields.status !== 'blocked').map((x) => x.sys.id)
  const byslot = new Map<string, Record<string, string>>()
  if (ids.length) {
    const bq = new URLSearchParams({
      limit: '100', include: '1', includeTypes: 'Content', 'fields.slot.en-US.sys.id[in]': ids.join(','),
      select: 'sys.id,sys.createdAt,fields.slot,fields.service,fields.customerName,fields.phone,fields.email,fields.notes',
    })
    const data = await ok(await auth.fetch(`${acda}/${CT.booking}/contents?${bq}`, adv), 'Loading bookings')
    const inc = new Map<string, Item>((data.include?.Content ?? []).map((c: Item) => [c.sys.id, c]))
    for (const { fields: f } of data.items as Item[]) {
      byslot.set(f.slot.sys.id, { customer: f.customerName, phone: f.phone, email: f.email, notes: f.notes ?? '', service: inc.get(f.service?.sys.id)?.fields.name ?? '' })
    }
  }
  return slots.map(({ sys, fields: f }) => ({
    slotId: sys.id, day: f.day, startAt: f.startAt, startMin: f.startMin, barberId: f.barber.sys.id, status: f.status, ...byslot.get(sys.id),
  }))
}
