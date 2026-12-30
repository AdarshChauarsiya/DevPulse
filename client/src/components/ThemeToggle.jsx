import { Moon, Sun } from 'lucide-react';
import { useTheme, useResolvedTheme } from '../store/themeStore';
import { cn } from '../lib/utils';

export default function ThemeToggle({ className }) {
  const toggle = useTheme((s) => s.toggle);
  const dark = useResolvedTheme() === 'dark';
  return (
    <button
      type="button"
      onClick={toggle}
      title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      className={cn('rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700', className)}
    >
      {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
    </button>
  );
}
