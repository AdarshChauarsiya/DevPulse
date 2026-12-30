import { useState } from 'react';
import toast from 'react-hot-toast';
import { Modal, Button, Field } from './ui';
import { api, errMsg } from '../lib/api';
import { useAuth } from '../store/authStore';

export default function CreateWorkspaceModal({ open, onClose }) {
  const setWorkspaces = useAuth((s) => s.setWorkspaces);
  const [form, setForm] = useState({ name: '', description: '' });
  const [loading, setLoading] = useState(false);
  const submit = async (e) => {
    e?.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post('/workspaces', form);
      setWorkspaces(data.workspaces, data.workspace._id);
      toast.success('Workspace created');
      setForm({ name: '', description: '' });
      onClose?.();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setLoading(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create workspace"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={loading}>Create</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <Field label="Workspace name" required>
          <input className="input" autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Rupeek Engineering Team" />
        </Field>
        <Field label="Description">
          <textarea className="input" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
      </form>
    </Modal>
  );
}
