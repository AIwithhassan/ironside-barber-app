// Run: node src/lib.check.ts
import assert from 'node:assert/strict'
import { buildLayout, slotsFor, fromKey, dayKey, nyInstant, nyToday, type Hours } from './lib.ts'

for (const cols of [2, 3, 4]) {
  const rows = buildLayout(10, cols)
  const flat = rows.flat().filter((i) => i >= 0)
  assert.deepEqual([...flat].sort((a, b) => a - b), [...Array(10).keys()], `every image once, cols=${cols}`)
  assert.ok(rows.every((r) => r.length === cols))
}

const hours: Hours = [[600, 960], null, [540, 1140], [540, 1140], [540, 1200], [540, 1140], [480, 1020]]
const past = new Date(2000, 0, 1)

const monday = fromKey('2030-01-07')
assert.equal(monday.getDay(), 1)
assert.deepEqual(slotsFor(monday, hours, ['a'], 30, [], past), [], 'closed on Monday')

const tue = fromKey('2030-01-08')
const free = slotsFor(tue, hours, ['a', 'b'], 45, [], past)
assert.equal(free[0].minutes, 540, 'first slot at opening')
assert.ok(free.at(-1)!.minutes + 45 <= 1140, 'last slot ends by closing')

// a holds 10:00-10:30: a 45-min 9:30 start overlaps, 10:30 does not; "any" falls back to b
const taken = [{ barberId: 'a', startMin: 600, endMin: 630 }]
const onlyA = slotsFor(tue, hours, ['a'], 45, taken, past)
assert.equal(onlyA.find((s) => s.minutes === 570)!.barberId, null, 'overlap blocked')
assert.equal(onlyA.find((s) => s.minutes === 600)!.barberId, null, 'exact slot blocked')
assert.equal(onlyA.find((s) => s.minutes === 630)!.barberId, 'a', 'touching end is free')
assert.equal(slotsFor(tue, hours, ['a', 'b'], 45, taken, past).find((s) => s.minutes === 600)!.barberId, 'b', 'any -> next barber')

const noon = nyInstant('2030-01-08', 720)
assert.ok(slotsFor(tue, hours, ['a'], 30, [], noon).every((s) => s.minutes > 720 || s.barberId === null), 'past slots not bookable')
assert.equal(dayKey(tue), '2030-01-08')
assert.equal(nyInstant('2030-01-08', 600).toISOString(), '2030-01-08T15:00:00.000Z', 'EST = UTC-5')
assert.equal(nyInstant('2030-07-09', 600).toISOString(), '2030-07-09T14:00:00.000Z', 'EDT = UTC-4')
assert.equal(nyInstant('2030-03-10', 600).toISOString(), '2030-03-10T14:00:00.000Z', 'DST start day')
assert.equal(nyToday(new Date('2030-01-09T03:00:00Z')), '2030-01-08', 'still the 8th in NY')
console.log('lib checks passed')
