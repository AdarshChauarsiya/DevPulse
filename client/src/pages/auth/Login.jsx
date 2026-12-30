import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { z } from 'zod';
import AuthShell from './AuthShell';
import { Button, Field } from '../../components/ui';
import { useAuth } from '../../store/authStore';
import { errMsg } from '../../lib/api';

const schema = z.object({ email: z.string().email('Enter a valid email'), password: z.string().min(1, 'Password is required') });

const DEMO = [
  ['Admin', 'admin@teamflow.dev'],
  ['Manager', 'manager@teamflow.dev'],
  ['Developer', 'dev@teamflow.dev'],
  ['QA', 'qa@teamflow.dev'],
  ['DevOps', 'devops@teamflow.dev'],
];

export default function Login() {
  const login = useAuth((s) => s.login);
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const submit = async (e, creds = form) => {
    e?.preventDefault();
    const parsed = schema.safeParse(creds);
    if (!parsed.success) return setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path[0], i.message])));
    setErrors({});
    setLoading(true);
    try {
      const data = await login(creds.email, creds.password);
      toast.success(`Welcome back, ${data.user.name.split(' ')[0]}!`);
      navigate(data.workspaces.length ? location.state?.from?.pathname || '/' : '/onboarding', { replace: true });
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Sign in" subtitle="Welcome back! Log in to your workspace.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email" error={errors.email}>
          <input className="input" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Password" error={errors.password}>
          <input className="input" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-xs font-medium text-brand-600 hover:underline">Forgot password?</Link>
        </div>
        <Button type="submit" className="w-full" size="lg" loading={loading}>Sign in</Button>
      </form>
      <p className="mt-4 text-center text-sm text-slate-500">
        New to TeamFlow? <Link to="/register" className="font-medium text-brand-600 hover:underline">Create an account</Link>
      </p>
      <div className="mt-8 rounded-lg border border-dashed border-slate-300 bg-surface p-3">
        <p className="mb-2 text-xs font-medium text-slate-500">Demo accounts · password <code className="rounded bg-slate-100 px-1">Password@123</code></p>
        <div className="flex flex-wrap gap-1.5">
          {DEMO.map(([label, email]) => (
            <button
              key={email}
              type="button"
              onClick={() => {
                const creds = { email, password: 'Password@123' };
                setForm(creds);
                submit(null, creds);
              }}
              className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-brand-50 hover:text-brand-700"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </AuthShell>
  );
}
