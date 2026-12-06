import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AuthProvider } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar, type PortalPage } from './components/Navbar';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { StudentPortal } from './pages/StudentPortal';
import { AdminPortal } from './pages/AdminPortal';

function PortalShell() {
  const [activePage, setActivePage] = useState<PortalPage>('home');

  return (
    <div className="min-h-screen flex flex-col bg-[linear-gradient(180deg,#EDEBFF_0%,#EAF1FF_100%)] text-[#1E1B4B] transition-colors duration-300">
      <Navbar activePage={activePage} onNavigate={setActivePage} />

      <main className="flex-1">
        {activePage === 'home' && <HomePage onNavigate={setActivePage} />}
        {activePage === 'student' && <StudentPortal onNavigate={setActivePage} />}
        {activePage === 'admin' && <AdminPortal onNavigate={setActivePage} />}
        {activePage === 'about' && <AboutPage onNavigate={setActivePage} />}
      </main>

      <footer className="bg-[linear-gradient(135deg,#1E1B4B_0%,#342B87_52%,#135D76_100%)] text-white border-t border-[#5146D8]/40 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-white/10 border border-white/20 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#6EE7B7]" />
            </span>
            <div>
              <div className="font-display font-semibold text-sm text-white">
                VVITU – Student ID Verification System
              </div>
              <div className="text-xs text-[#C7D2FE] mt-0.5">
                Vasireddy Venkatadri International Technological University
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#E0E7FF]">
            <button
              type="button"
              onClick={() => setActivePage('home')}
              className="hover:text-[#F9A8D4] transition-colors cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => setActivePage('student')}
              className="hover:text-[#7DD3FC] transition-colors cursor-pointer"
            >
              Student Portal
            </button>
            <button
              type="button"
              onClick={() => setActivePage('admin')}
              className="hover:text-[#6EE7B7] transition-colors cursor-pointer"
            >
              Admin Portal
            </button>
            <button
              type="button"
              onClick={() => setActivePage('about')}
              className="hover:text-[#FCD34D] transition-colors cursor-pointer"
            >
              About
            </button>
          </div>

          <p className="text-xs text-[#C7D2FE]">
            Secure Campus Identity Verification Portal
          </p>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PortalShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
