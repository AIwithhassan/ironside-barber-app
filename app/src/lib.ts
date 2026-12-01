// Shop types + pure helpers. Data comes from Weegloo (see weegloo.ts).

export type Service = { id: string; sysId: string; name: string; category: string; duration: number; price: number; blurb: string; image: string }
export type Barber = { id: string; sysId: string; name: string; role: string; specialty: string; bio: string; photo?: string }
// Opening hours in minutes from midnight, indexed by Date.getDay() (0 = Sunday); null = closed.
export type Hours = ([number, number] | null)[]
export type Taken = { barberId: string; startMin: number; endMin: number }

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export const colsFor = (w: number) => (w < 640 ? 2 : w < 1024 ? 3 : 4)

// Scattered gallery grid from design.md: one image per row, a second every third row; -1 = empty cell.
export function buildLayout(count: number, cols: number): number[][] {
  const rows: number[][] = []
  for (let r = 0, i = 0; i < count; r++) {
    const row = Array<number>(cols).fill(-1)
    const a = (r * 2 + (r % 2)) % cols
    row[a] = i++
    if (r % 3 === 0 && i < count) {
      let b = (a + 2) % cols
      if (b === a) b = (a + 1) % cols
      row[b] = i++
    }
    rows.push(row)
  }
  return rows
}

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }
export const fmtTime = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

// The shop runs on New York time whatever the visitor's clock says. Day keys and slot minutes are NY wall time.
export const TZ = 'America/New_York'
export const nyToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now) // YYYY-MM-DD
const nyParts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
const offsetAt = (t: number) => {
  const p = Object.fromEntries(nyParts.formatToParts(new Date(t)).map((x) => [x.type, x.value]))
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - t
}
// The real instant of NY wall time `min` minutes into `day`; second pass settles DST edges.
export function nyInstant(day: string, min: number): Date {
  const [y, m, d] = day.split('-').map(Number)
  const wall = Date.UTC(y, m - 1, d, 0, min)
  return new Date(wall - offsetAt(wall - offsetAt(wall)))
}

export function nextDays(n: number, now = new Date()): Date[] {
  const from = fromKey(nyToday(now))
  return Array.from({ length: n }, (_, i) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + i))
}

export type Slot = { minutes: number; barberId: string | null } // barberId null = no chair free

// 30-minute grid inside opening hours; a slot is free for a barber when no taken block overlaps it.
export function slotsFor(date: Date, hours: Hours, barberIds: string[], duration: number, taken: Taken[], now = new Date()): Slot[] {
  const h = hours[date.getDay()]
  if (!h) return []
  const out: Slot[] = []
  for (let m = h[0]; m + duration <= h[1]; m += 30) {
    const start = nyInstant(dayKey(date), m)
    const free = start > now
      ? barberIds.find((id) => !taken.some((t) => t.barberId === id && t.startMin < m + duration && t.endMin > m))
      : undefined
    out.push({ minutes: m, barberId: free ?? null })
  }
  return out
}
