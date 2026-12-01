import { DAY_NAMES, fmtTime } from '../lib.ts'
import { useShop, type Shop } from '../weegloo.ts'
import { Page, btn } from '../ui.tsx'
import type { ReactNode } from 'react'

// Renders children once shop data has loaded from Weegloo.
function WithShop({ kicker, title, children }: { kicker: string; title: string; children: (shop: Shop) => ReactNode }) {
  const { shop, error } = useShop()
  return <Page kicker={kicker} title={title}>{shop ? children(shop) : <p className="text-[14px]">{error || 'Loading…'}</p>}</Page>
}

export function Services() {
  return (
    <WithShop kicker="(01) The menu" title="Services">{({ services }) =>
      [...new Set(services.map((s) => s.category))].map((cat) => (
        <section key={cat} className="mb-16">
          <h2 className="mb-4 text-[13px] uppercase">{cat}</h2>
          <ul className="border-t border-black">
            {services.filter((s) => s.category === cat).map((s) => (
              <li key={s.id} className="grid grid-cols-[88px_1fr_auto] gap-x-4 gap-y-2 border-b border-black py-6 sm:grid-cols-[120px_1fr_auto] lg:grid-cols-[160px_1.2fr_2fr_120px_auto] lg:items-center lg:gap-x-6">
                <img src={s.image} alt={s.name} loading="lazy" decoding="async" className="row-span-3 aspect-[4/5] w-full object-cover lg:row-span-1" />
                <h3 className="text-[28px] leading-none tracking-[-0.04em] uppercase lg:text-[40px]">{s.name}</h3>
                <p className="text-[28px] leading-none tracking-[-0.04em] lg:order-3 lg:text-[40px]">${s.price}</p>
                <p className="col-span-2 max-w-md text-[14px] leading-[1.4] lg:order-2 lg:col-span-1">
                  {s.blurb} <span className="whitespace-nowrap uppercase opacity-50">· {s.duration} min</span>
                </p>
                <a href={`#/book?service=${s.id}`} className="col-span-2 text-[13px] uppercase underline underline-offset-4 lg:order-4 lg:col-span-1">Book this →</a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </WithShop>
  )
}

const initials = (name: string) => name.split(' ').map((w) => w[0]).join('')

export function Barbers() {
  return (
    <WithShop kicker="(02) The chairs" title="Barbers">{({ barbers }) => (
      <div className="grid gap-px bg-black sm:grid-cols-2 lg:grid-cols-4">
        {barbers.map((b) => (
          <article key={b.id} className="flex flex-col bg-white p-5 lg:min-h-[480px]">
            {b.photo
              ? <img src={b.photo} alt={b.name} loading="lazy" decoding="async" className="aspect-[4/5] w-full object-cover object-[50%_20%]" />
              : <div className="flex aspect-[4/5] w-full items-center justify-center bg-black text-[64px] tracking-[-0.04em] text-white" aria-hidden>{initials(b.name)}</div>}
            <p className="mt-5 text-[12px] uppercase opacity-50">{b.role}</p>
            <h2 className="mt-1 text-[30px] leading-none tracking-[-0.04em] uppercase">{b.name}</h2>
            <p className="mt-3 text-[14px] leading-[1.4]">{b.bio}</p>
            <p className="mt-2 text-[12px] uppercase">Known for: {b.specialty}</p>
            <a href={`#/book?barber=${b.id}`} className={`${btn} mt-auto self-start !h-11 !px-5 !text-[13px]`}>Book with {b.name.split(' ')[0]}</a>
          </article>
        ))}
      </div>
    )}</WithShop>
  )
}

export function Visit() {
  const order = [2, 3, 4, 5, 6, 0, 1]
  return (
    <WithShop kicker="(03) Find us" title="Visit">{({ hours }) => (
      <div className="grid gap-12 lg:grid-cols-2">
        <div>
          <p className="text-[30px] leading-[1.05] tracking-[-0.04em] uppercase lg:text-[40px]">14 Foundry Lane<br />Old Town<br />Ironside Barber Co.</p>
          <p className="mt-6 text-[14px] leading-[1.4]">Two doors down from the bakery, red-and-white pole outside. Walk-ins always welcome; bookings get the chair first.</p>
          <p className="mt-6 text-[14px]">(555) 014-2009<br />hello@ironside.example</p>
          <a href="#/book" className={`${btn} mt-8`}>Book a chair</a>
        </div>
        <table className="w-full border-t border-black text-[15px] uppercase">
          <tbody>
            {order.map((d) => {
              const h = hours[d]
              return (
                <tr key={d} className="border-b border-black">
                  <td className="py-4">{DAY_NAMES[d]}</td>
                  <td className="py-4 text-right">{h ? `${fmtTime(h[0])} – ${fmtTime(h[1])}` : 'Closed'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )}</WithShop>
  )
}
