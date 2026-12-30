import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Camera, Save, KeyRound, Building2, User, Palette, Sun, Moon, Monitor } from 'lucide-react';
import { useAuth, useRole } from '../store/authStore';
import { useFetch } from '../lib/hooks';
import { api, errMsg } from '../lib/api';
import { PageHeader, Button, Field, Avatar, Tabs, Select } from '../components/ui';
import { RoleBadge } from '../components/badges';
import { PRIORITIES } from '../lib/constants';
import { useTheme } from '../store/themeStore';
import { cn } from '../lib/utils';

function Profile() {
  const { user, setUser } = useAuth();
  const [form, setForm] = useState({ name: user.name, title: user.title || '', phone: user.phone || '', bio: user.bio || '' });
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);
  const save = async () => {
    setSaving(true);
    try {
      const { data } = await api.patch('/users/me', form);
      setUser(data.user);
      toast.success('Profile updated');
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  const upload = async (file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('avatar', file);
    try {
      const { data } = await api.post('/users/me/avatar', fd);
      setUser(data.user);
      toast.success('Profile picture updated');
    } catch (err) {
      toast.error(errMsg(err));
    }
  };
  const removeAvatar = async () => {
    const { data } = await api.delete('/users/me/avatar');
    setUser(data.user);
  };
  return (
    <div className="card max-w-2xl p-6">
      <div className="mb-6 flex items-center gap-4">
        <div className="relative">
          <Avatar user={user} size="xl" />
          <button onClick={() => fileRef.current?.click()} className="absolute bottom-0 right-0 rounded-full bg-brand-600 p-1.5 text-white shadow hover:bg-brand-700"><Camera className="h-3.5 w-3.5" /></button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files[0])} />
        </div>
        <div>
          <p className="text-lg font-semibold">{user.name}</p>
          <p className="text-sm text-slate-500">{user.email}</p>
          {user.avatar && <button onClick={removeAvatar} className="mt-1 text-xs text-red-600 hover:underline">Remove picture</button>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Full name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Job title"><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
        <Field label="Email"><input className="input" value={user.email} disabled /></Field>
        <Field label="Phone"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        <Field label="Bio" className="col-span-2"><textarea className="input" rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></Field>
      </div>
      <Button className="mt-4" icon={Save} onClick={save} loading={saving}>Save profile</Button>
    </div>
  );
}

function Password() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (form.newPassword !== form.confirm) return toast.error('Passwords do not match');
    setSaving(true);
    try {
      await api.post('/users/me/password', { currentPassword: form.currentPassword, newPassword: form.newPassword });
      toast.success('Password changed');
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="card max-w-md space-y-3 p-6">
      <Field label="Current password"><input type="password" className="input" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} /></Field>
      <Field label="New password" hint="At least 8 characters"><input type="password" className="input" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} /></Field>
      <Field label="Confirm new password"><input type="password" className="input" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} /></Field>
      <Button icon={KeyRound} onClick={save} loading={saving}>Change password</Button>
    </div>
  );
}

function WorkspaceSettings() {
  const role = useRole();
  const isAdmin = role === 'ADMIN';
  const { refresh } = useAuth();
  const { data } = useFetch('/workspaces/current');
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (data) setForm({ name: data.workspace.name, description: data.workspace.description || '', settings: { ...data.workspace.settings } });
  }, [data]);
  if (!form) return null;
  const save = async () => {
    setSaving(true);
    try {
      await api.patch('/workspaces/current', form);
      await refresh();
      toast.success('Workspace updated');
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  const setS = (k, v) => setForm({ ...form, settings: { ...form.settings, [k]: v } });
  return (
    <div className="card max-w-2xl space-y-3 p-6">
      {!isAdmin && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Only workspace admins can change these settings.</p>}
      <div className="flex items-center gap-2 text-sm text-slate-500">Your role: <RoleBadge role={role} /> · Owner: {data.workspace.owner?.name}</div>
      <Field label="Workspace name"><input className="input" disabled={!isAdmin} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
      <Field label="Description"><textarea className="input" rows={3} disabled={!isAdmin} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Timezone"><input className="input" disabled={!isAdmin} value={form.settings.timezone} onChange={(e) => setS('timezone', e.target.value)} /></Field>
        <Field label="Default ticket priority"><Select disabled={!isAdmin} value={form.settings.defaultIssuePriority} onChange={(e) => setS('defaultIssuePriority', e.target.value)} options={PRIORITIES} /></Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" disabled={!isAdmin} checked={!!form.settings.requireCmrForProduction} onChange={(e) => setS('requireCmrForProduction', e.target.checked)} />
        Require an approved CMR for production deployments
      </label>
      {isAdmin && <Button icon={Save} onClick={save} loading={saving}>Save workspace</Button>}
    </div>
  );
}

const THEMES = [
  { value: 'light', label: 'Light', icon: Sun, preview: 'bg-white border-[#e2e8f0]', bar: 'bg-[#e2e8f0]' },
  { value: 'dark', label: 'Dark', icon: Moon, preview: 'bg-[#131c2e] border-[#263247]', bar: 'bg-[#36445a]' },
  { value: 'system', label: 'System', icon: Monitor, preview: 'bg-gradient-to-r from-white from-50% to-[#131c2e] to-50% border-[#94a3b8]', bar: 'bg-[#94a3b8]/50' },
];

function Appearance() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="card max-w-2xl p-6">
      <h3 className="font-semibold text-slate-900">Theme</h3>
      <p className="mt-1 text-sm text-slate-500">Choose how TeamFlow looks on this device. System follows your OS setting.</p>
      <div className="mt-4 grid grid-cols-3 gap-3" role="radiogroup">
        {THEMES.map((t) => (
          <button key={t.value} type="button" role="radio" aria-checked={theme === t.value} onClick={() => setTheme(t.value)}
            className={cn('rounded-xl border-2 p-2 text-left transition', theme === t.value ? 'border-brand-500' : 'border-transparent hover:border-slate-200')}>
            <div className={cn('h-20 rounded-lg border p-2', t.preview)}>
              <div className={cn('h-2 w-1/2 rounded', t.bar)} />
              <div className={cn('mt-2 h-2 w-3/4 rounded', t.bar)} />
              <div className="mt-2 h-2 w-1/3 rounded bg-brand-500" />
            </div>
            <span className="mt-2 flex items-center gap-1.5 text-sm font-medium text-slate-700"><t.icon className="h-4 w-4" />{t.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Settings() {
  const [tab, setTab] = useState('profile');
  return (
    <div>
      <PageHeader title="Settings" subtitle="Manage your profile, security and workspace preferences." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'profile', label: <span className="flex items-center gap-1.5"><User className="h-4 w-4" />Profile</span> },
        { value: 'password', label: <span className="flex items-center gap-1.5"><KeyRound className="h-4 w-4" />Password</span> },
        { value: 'appearance', label: <span className="flex items-center gap-1.5"><Palette className="h-4 w-4" />Appearance</span> },
        { value: 'workspace', label: <span className="flex items-center gap-1.5"><Building2 className="h-4 w-4" />Workspace</span> },
      ]} />
      {tab === 'profile' && <Profile />}
      {tab === 'password' && <Password />}
      {tab === 'appearance' && <Appearance />}
      {tab === 'workspace' && <WorkspaceSettings />}
    </div>
  );
}
