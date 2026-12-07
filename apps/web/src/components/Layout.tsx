import { Link, NavLink, Outlet } from 'react-router';
import { useCart } from '../cart/context';
import { DevBar } from './DevBar';

function LogoMark() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="9" fill="var(--color-primary)" />
      <path
        d="M11 23V9h11M11 16h8"
        stroke="#fff"
        strokeWidth="3.2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function Layout() {
  const { itemCount } = useCart();
  return (
    <div className="page">
      <DevBar />
      <header className="header">
        <nav className="container nav" aria-label="Main">
          <Link to="/" className="brand">
            <LogoMark />
            <span>Fena Store</span>
          </Link>
          <div className="nav-links">
            <NavLink to="/" end>
              Shop
            </NavLink>
            <NavLink to="/orders">Orders</NavLink>
            <NavLink to="/cart" className="nav-cart">
              Cart{' '}
              <span className="count" aria-label={`${itemCount} items`}>
                {itemCount}
              </span>
            </NavLink>
          </div>
        </nav>
      </header>
      <main className="container main">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="container footer-inner">
          <span>Demo shop for the Fena assessment · payments and emails are simulated</span>
        </div>
      </footer>
    </div>
  );
}
