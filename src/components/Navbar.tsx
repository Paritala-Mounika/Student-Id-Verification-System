import { useState } from 'react';
import { Menu, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export type PortalPage = 'home' | 'student' | 'admin' | 'about';

interface NavbarProps {
  activePage: PortalPage;
  onNavigate: (page: PortalPage) => void;
}

const NAV_ACCENTS: Record<
  PortalPage,
  { activeText: string; activeBorder: string; mobileBg: string; hoverText: string }
> = {
  home: {
    activeText: 'text-[#5146D8]',
    activeBorder: 'border-[#5146D8]',
    mobileBg: 'bg-[#EDEBFF] text-[#5146D8]',
    hoverText: 'hover:text-[#5146D8] hover:border-[#5146D8]/40',
  },
  student: {
    activeText: 'text-[#2563EB]',
    activeBorder: 'border-[#2563EB]',
    mobileBg: 'bg-[#EAF1FF] text-[#2563EB]',
    hoverText: 'hover:text-[#2563EB] hover:border-[#2563EB]/40',
  },
  admin: {
    activeText: 'text-[#0F9D78]',
    activeBorder: 'border-[#0F9D78]',
    mobileBg: 'bg-[#E3F5F3] text-[#0F9D78]',
    hoverText: 'hover:text-[#0F9D78] hover:border-[#0F9D78]/40',
  },
  about: {
    activeText: 'text-[#D94F91]',
    activeBorder: 'border-[#D94F91]',
    mobileBg: 'bg-[#FCEAF3] text-[#D94F91]',
    hoverText: 'hover:text-[#D94F91] hover:border-[#D94F91]/40',
  },
};

export function Navbar({ activePage, onNavigate }: NavbarProps) {
  const { user, isAdmin, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { id: PortalPage; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'student', label: 'Student Portal' },
    { id: 'admin', label: 'Admin Portal' },
    { id: 'about', label: 'About' },
  ];

  const handleNav = (page: PortalPage) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-[#D8DAFA] shadow-2xs">
      <div className="h-1 w-full bg-[linear-gradient(90deg,#5146D8_0%,#2563EB_28%,#0F9D78_56%,#E0A526_78%,#D94F91_100%)]" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center gap-3 text-left whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5146D8]"
        >
          <span className="w-9 h-9 rounded-xl bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_65%,#D94F91_100%)] text-white flex items-center justify-center shrink-0 shadow-sm shadow-[#5146D8]/25">
            <ShieldCheck className="w-5 h-5 text-white" />
          </span>
          <span className="font-display font-bold text-sm sm:text-base tracking-tight text-[#1E1B4B] whitespace-nowrap">
            VVITU – Student ID Verification System
          </span>
        </button>

        {/* Zone 2: 4 Single-line Navigation Links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Main navigation">
          {navItems.map((item) => {
            const isActive = activePage === item.id;
            const accent = NAV_ACCENTS[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`text-sm font-semibold whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? `${accent.activeText} ${accent.activeBorder}`
                    : `text-[#312E59] border-transparent ${accent.hoverText}`
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="hidden md:flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => logout()}
              className="px-4 py-2 text-xs font-semibold text-[#5146D8] bg-[#F3F4FF] hover:bg-[#5146D8] hover:text-white border border-[#5146D8]/30 rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
              title={`Signed in as ${user.email || 'user'}${isAdmin ? ' (Admin)' : ''}`}
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNav('student')}
              className="px-4.5 py-2 text-xs font-semibold text-white bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_100%)] hover:brightness-110 rounded-xl shadow-sm shadow-[#5146D8]/25 transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Portal Login
            </button>
          )}
        </div>

        {/* Mobile Menu Trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden w-11 h-11 flex items-center justify-center rounded-xl text-[#1E1B4B] hover:bg-[#F3F4FF] cursor-pointer"
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden bg-white border-t border-[#E0E2FA] px-4 py-3 space-y-1">
          {navItems.map((item) => {
            const accent = NAV_ACCENTS[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full text-left px-3.5 py-3 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                  activePage === item.id
                    ? accent.mobileBg
                    : 'text-[#312E59] hover:bg-[#F3F4FF]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <div className="pt-2 border-t border-[#E0E2FA]">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  logout();
                  setMobileOpen(false);
                }}
                className="w-full text-left px-3.5 py-3 rounded-xl text-sm font-semibold text-[#5146D8] bg-[#F3F4FF] hover:bg-[#E0E2FA]/60 cursor-pointer"
              >
                Sign Out ({user.email})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleNav('student')}
                className="w-full text-center px-4 py-3 rounded-xl text-sm font-semibold text-white bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_100%)] hover:brightness-110 transition-all cursor-pointer"
              >
                Portal Login
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
