import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import AuthShell from './AuthShell';
import { Button, Field } from '../../components/ui';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../store/authStore';

export default function Onboarding() {
  const { token, workspaces, setWorkspaces, logout, refresh } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', description: '' });
  const [loading, setLoading] = useState(false);
  if (!token) return <Navigate to="/login" replace />;
  if (workspaces.length) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post('/workspaces', form);
      setWorkspaces(data.workspaces, data.workspace._id);
      toast.success('Workspace created – you are its Admin');
      navigate('/');
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Create your workspace" subtitle="A workspace holds your team's projects, tickets and requests. Waiting for an invite? Ask your admin to add your email, then refresh.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Workspace name">
          <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Acme Engineering" />
        </Field>
        <Field label="Description">
          <textarea className="input" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={loading}>Create workspace</Button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        <button onClick={() => refresh().catch(() => {})} className="font-medium text-brand-600 hover:underline">Check for invites</button>
        <button onClick={() => { logout(); navigate('/login'); }} className="text-slate-500 hover:underline">Log out</button>
      </div>
    </AuthShell>
  );
}
