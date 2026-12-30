import { useState } from 'react';
import toast from 'react-hot-toast';
import { UserPlus, Search, Trash2, Mail, Users, Ban, CheckCircle2 } from 'lucide-react';
import { useFetch, useDebounce } from '../lib/hooks';
import { useAuth, useRole } from '../store/authStore';
import { api, errMsg } from '../lib/api';
import { PageHeader, Button, Spinner, EmptyState, Select, Avatar, Modal, Field, Badge, ConfirmModal } from '../components/ui';
import { RoleBadge } from '../components/badges';
import { ROLES } from '../lib/constants';
import { fmtDate, timeAgo } from '../lib/utils';

export default function Members() {
  const me = useAuth((s) => s.user);
  const role = useRole();
  const isAdmin = role === 'ADMIN';
  const canInvite = ['ADMIN', 'MANAGER'].includes(role);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const debounced = useDebounce(search);
  const { data, loading, reload } = useFetch('/workspaces/current/members', { search: debounced, role: roleFilter });
  const { data: invData, reload: reloadInv } = useFetch('/workspaces/current/invitations', {}, { enabled: canInvite });
  const [inviting, setInviting] = useState(false);
  const [invite, setInvite] = useState({ email: '', role: 'DEVELOPER' });
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(null);

  const sendInvite = async () => {
    setSaving(true);
    try {
      const { data: res } = await api.post('/workspaces/current/invitations', invite);
      toast.success(res.message);
      setInvite({ email: '', role: 'DEVELOPER' });
      setInviting(false);
      reload(true);
      reloadInv(true);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const update = async (userId, patch, msg) => {
    try {
      await api.patch(`/workspaces/current/members/${userId}`, patch);
      toast.success(msg);
      reload(true);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const remove = async () => {
    try {
      await api.delete(`/workspaces/current/members/${removing.user._id}`);
      toast.success('Member removed');
      setRemoving(null);
      reload(true);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const revoke = async (id) => {
    try {
      await api.delete(`/workspaces/current/invitations/${id}`);
      reloadInv(true);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const members = data?.members || [];

  return (
    <div>
      <PageHeader title="Team Members" subtitle={`${members.length} members · manage roles and access`}
        actions={canInvite && <Button icon={UserPlus} onClick={() => setInviting(true)}>Invite member</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select className="w-52" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} placeholder="All roles" options={ROLES} />
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? <Spinner /> : !members.length ? <EmptyState icon={Users} title="No members found" /> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr><th className="table-th">Member</th><th className="table-th">Role</th><th className="table-th">Status</th><th className="table-th">Joined</th><th className="table-th">Last login</th>{isAdmin && <th className="table-th text-right">Actions</th>}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((m) => {
                  const self = m.user._id === me?._id;
                  const locked = self || m.isOwner || !isAdmin;
                  return (
                    <tr key={m.user._id} className="hover:bg-slate-50">
                      <td className="table-td">
                        <div className="flex items-center gap-3">
                          <Avatar user={m.user} size="md" />
                          <div>
                            <p className="font-medium text-slate-800">{m.user.name} {self && <span className="text-xs text-slate-400">(you)</span>} {m.isOwner && <Badge className="ml-1 bg-amber-50 text-amber-700">Owner</Badge>}</p>
                            <p className="text-xs text-slate-500">{m.user.email}{m.user.title && ` · ${m.user.title}`}</p>
                          </div>
                        </div>
                      </td>
                      <td className="table-td">
                        {locked ? <RoleBadge role={m.role} /> : (
                          <Select className="w-52 py-1.5" value={m.role} onChange={(e) => update(m.user._id, { role: e.target.value }, `Role updated to ${ROLES[e.target.value]}`)} options={ROLES} />
                        )}
                      </td>
                      <td className="table-td">{m.status === 'ACTIVE' ? <Badge className="bg-emerald-50 text-emerald-700">Active</Badge> : <Badge className="bg-red-50 text-red-700">Deactivated</Badge>}</td>
                      <td className="table-td text-xs text-slate-500">{fmtDate(m.joinedAt)}</td>
                      <td className="table-td text-xs text-slate-500">{m.user.lastLoginAt ? timeAgo(m.user.lastLoginAt) : 'Never'}</td>
                      {isAdmin && (
                        <td className="table-td text-right">
                          {!locked && (
                            <div className="flex justify-end gap-1">
                              {m.status === 'ACTIVE'
                                ? <Button size="sm" variant="ghost" icon={Ban} onClick={() => update(m.user._id, { status: 'DEACTIVATED' }, 'Member deactivated')}>Deactivate</Button>
                                : <Button size="sm" variant="ghost" icon={CheckCircle2} onClick={() => update(m.user._id, { status: 'ACTIVE' }, 'Member reactivated')}>Activate</Button>}
                              <Button size="sm" variant="ghost" icon={Trash2} className="text-red-600 hover:bg-red-50" onClick={() => setRemoving(m)} />
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {canInvite && invData?.invitations?.length > 0 && (
        <div className="card mt-4">
          <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-700">Pending invitations</h3>
          <ul className="divide-y divide-slate-100">
            {invData.invitations.map((i) => (
              <li key={i._id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Mail className="h-4 w-4 text-slate-400" />
                <span className="flex-1">{i.email}</span>
                <RoleBadge role={i.role} />
                <span className="text-xs text-slate-400">by {i.invitedBy?.name} · {timeAgo(i.createdAt)}</span>
                <Button size="sm" variant="ghost" onClick={() => revoke(i._id)}>Revoke</Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Modal open={inviting} onClose={() => setInviting(false)} title="Invite team member" size="sm"
        footer={<><Button variant="secondary" onClick={() => setInviting(false)}>Cancel</Button><Button onClick={sendInvite} loading={saving}>Send invite</Button></>}>
        <div className="space-y-3">
          <Field label="Email" required hint="Existing users are added immediately; new users join automatically when they sign up with this email.">
            <input type="email" className="input" autoFocus value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} />
          </Field>
          <Field label="Role"><Select value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value })} options={isAdmin ? ROLES : Object.fromEntries(Object.entries(ROLES).filter(([k]) => k !== 'ADMIN'))} /></Field>
        </div>
      </Modal>
      <ConfirmModal open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} title="Remove member?" confirmLabel="Remove"
        message={`${removing?.user.name} will lose access to this workspace. Their tickets and history remain.`} />
    </div>
  );
}
