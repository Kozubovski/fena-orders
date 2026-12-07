import { NavLink } from 'react-router';
import { SERVICE_LINKS } from '../lib/services';

export function DevBar() {
  if (!import.meta.env.DEV) {
    return null;
  }
  return (
    <nav className="dev-bar" aria-label="Developer tools">
      <div className="container dev-bar-inner">
        <span className="dev-bar-label">Dev</span>
        <NavLink to="/dev">Test tools</NavLink>
        {SERVICE_LINKS.slice(0, 2).map((link) => (
          <a key={link.name} href={link.url} target="_blank" rel="noreferrer">
            {link.name} ↗
          </a>
        ))}
      </div>
    </nav>
  );
}
