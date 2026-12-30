import { CheckCircle2 } from 'lucide-react';
import ThemeToggle from '../../components/ThemeToggle';

export default function AuthShell({ title, subtitle, children }) {
  return (
    <div className="flex min-h-full">
      <div className="hidden w-1/2 flex-col justify-between bg-gradient-to-br from-[#4338ca] via-[#4f46e5] to-[#7c3aed] p-12 text-white lg:flex">
        <div className="flex items-center gap-2">
          <img src="/logo.svg" className="h-9 w-9 rounded-lg ring-2 ring-white/30" alt="" />
          <span className="text-xl font-bold">TeamFlow</span>
        </div>
        <div>
          <h2 className="text-3xl font-semibold leading-tight">Engineering projects and change management, in one place.</h2>
          <ul className="mt-8 space-y-3 text-[#e0e7ff]">
            {['Kanban boards, sprints & tickets', 'CMR, MCR & infrastructure requests', 'Manager approvals with full audit trail', 'Real-time notifications & analytics'].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-[#6ee7b7]" /> {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-[#c7d2fe]">© {new Date().getFullYear()} TeamFlow</p>
      </div>
      <div className="relative flex flex-1 items-center justify-center p-6">
        <ThemeToggle className="absolute right-4 top-4" />
        <div className="w-full max-w-sm">
          <div className="mb-6 flex items-center gap-2 lg:hidden">
            <img src="/logo.svg" className="h-8 w-8" alt="" />
            <span className="text-lg font-bold">TeamFlow</span>
          </div>
          <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}
