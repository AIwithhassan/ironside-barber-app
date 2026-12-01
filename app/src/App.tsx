import { useEffect, useState } from 'react'
import Home from './Home.tsx'
import { Header, Logo, Menu } from './ui.tsx'
import { Barbers, Services, Visit } from './pages/Info.tsx'
import Book from './pages/Book.tsx'
import Bookings from './pages/Bookings.tsx'
import Portal from './pages/Portal.tsx'
import { auth } from './weegloo.ts'

// Return trips land on "/?…": Stripe (?order=…) goes to My bookings; Google sign-in (?exchangeToken=…) resumes where it left off.
const query = new URLSearchParams(location.search)
if (query.has('order')) history.replaceState(null, '', `/#/bookings?${query}`)
else if (query.has('exchangeToken')) {
  auth.handleCallback()
    .then(() => { const to = auth.consumeReturnTo(); if (to) location.hash = to })
    .catch((e) => { console.error('Sign-in failed', e); alert('Sign-in failed. Please try again.') })
}

// shortcut: hash routing, no router dependency; switch to react-router if pages need nested routes or SSR.
function useHash() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => { setHash(location.hash); window.scrollTo(0, 0) }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  const [path, query = ''] = hash.replace(/^#/, '').split('?')
  return { path: path || '/', params: new URLSearchParams(query) }
}

export default function App() {
  const { path, params } = useHash()
  const [menu, setMenu] = useState(false)
  const home = path === '/'

  return (
    <>
      <Header onMenu={() => setMenu(true)} />
      {!home && (
        <a href="#/" className="fixed top-4 left-4 z-20 mix-blend-exclusion lg:top-8 lg:left-8" aria-label="Home">
          <Logo className="w-[124px] lg:w-[170px]" />
        </a>
      )}
      {home ? <Home />
        : path === '/services' ? <Services />
        : path === '/barbers' ? <Barbers />
        : path === '/visit' ? <Visit />
        : path === '/book' ? <Book key={params.toString()} params={params} />
        : path === '/bookings' ? <Bookings key={params.toString()} params={params} />
        : path === '/portal' ? <Portal />
        : <Home />}
      {menu && <Menu onClose={() => setMenu(false)} />}
    </>
  )
}
