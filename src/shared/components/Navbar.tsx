import { NavLink } from 'react-router-dom';

const NAV_ITEMS = [
  { to: '/today', label: 'Today' },
  { to: '/watch', label: 'Watch' },
  { to: '/register', label: 'Register' },
  { to: '/suppliers', label: 'Suppliers' },
  { to: '/rules', label: 'Rules' },
  { to: '/sales', label: 'Sales' },
  { to: '/summary', label: 'Summary' },
  { to: '/history', label: 'History' },
];

export function Navbar() {
  return (
    <nav className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <NavLink
          to="/today"
          className="text-lg font-semibold tracking-tight text-slate-900"
        >
          Pharmacy Shelf
        </NavLink>
        <div className="flex flex-wrap items-center gap-1 sm:gap-2">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </div>
      </div>
    </nav>
  );
}
