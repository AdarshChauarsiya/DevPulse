import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Modal, Button, Field, Select } from './ui';
import { api, errMsg } from '../lib/api';
import { useFetch, useMembers } from '../lib/hooks';
import { ISSUE_TYPES, PRIORITIES, STATUSES } from '../lib/constants';
import { toInputDate } from '../lib/utils';

const empty = { project: '', type: 'TASK', title: '', description: '', priority: 'MEDIUM', status: 'TODO', assignee: '', dueDate: '', labels: '', storyPoints: '', sprint: '', parent: '' };

/** Create or edit a ticket. Pass `issue` to edit; `defaults` to prefill when creating. */
export default function IssueFormModal({ open, onClose, issue, defaults = {}, onSaved }) {
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const members = useMembers();
  const { data: projData } = useFetch('/projects', {}, { enabled: open });
  const projects = projData?.projects || [];
  const projectId = form.project;
  const { data: sprintData } = useFetch('/sprints', { project: projectId }, { enabled: open && !!projectId });
  const { data: parentData } = useFetch('/issues', { project: projectId, limit: 200, type: 'EPIC,STORY,TASK,BUG' }, { enabled: open && !!projectId });

  useEffect(() => {
    if (!open) return;
    if (issue) {
      setForm({
        project: issue.project?._id || issue.project,
        type: issue.type,
        title: issue.title,
        description: issue.description || '',
        priority: issue.priority,
        status: issue.status,
        assignee: issue.assignee?._id || '',
        dueDate: toInputDate(issue.dueDate),
        labels: (issue.labels || []).join(', '),
        storyPoints: issue.storyPoints ?? '',
        sprint: issue.sprint?._id || '',
        parent: issue.parent?._id || '',
      });
    } else {
      setForm({ ...empty, ...defaults });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, issue]);

  useEffect(() => {
    if (open && !issue && !form.project && projects.length) setForm((f) => ({ ...f, project: projects[0]._id }));
  }, [open, issue, projects, form.project]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e?.preventDefault();
    setSaving(true);
    const payload = {
      ...form,
      labels: form.labels.split(',').map((l) => l.trim()).filter(Boolean),
      storyPoints: form.storyPoints === '' ? null : Number(form.storyPoints),
    };
    try {
      let saved;
      if (issue) {
        const { project, ...rest } = payload;
        saved = (await api.patch(`/issues/${issue._id}`, rest)).data.issue;
        toast.success('Ticket updated');
      } else {
        saved = (await api.post('/issues', payload)).data.issue;
        toast.success(`${saved.key} created`);
      }
      onSaved?.(saved);
      onClose();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const sprints = (sprintData?.sprints || []).filter((s) => s.status !== 'COMPLETED');
  const parents = (parentData?.items || []).filter((i) => i._id !== issue?._id);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={issue ? `Edit ${issue.key}` : 'Create ticket'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving}>{issue ? 'Save changes' : 'Create ticket'}</Button>
        </>
      }
    >
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <Field label="Project" required>
          <Select value={form.project} onChange={set('project')} disabled={!!issue} options={projects.map((p) => ({ value: p._id, label: `${p.key} – ${p.name}` }))} placeholder="Select project" />
        </Field>
        <Field label="Issue type" required>
          <Select value={form.type} onChange={set('type')} options={ISSUE_TYPES} />
        </Field>
        <Field label="Title" required className="col-span-2">
          <input className="input" value={form.title} onChange={set('title')} placeholder="e.g. Implement Login API" autoFocus />
        </Field>
        <Field label="Description" className="col-span-2">
          <textarea className="input font-mono text-[13px]" rows={5} value={form.description} onChange={set('description')} placeholder="Details, acceptance criteria…" />
        </Field>
        <Field label="Priority">
          <Select value={form.priority} onChange={set('priority')} options={PRIORITIES} />
        </Field>
        <Field label="Status">
          <Select value={form.status} onChange={set('status')} options={STATUSES} />
        </Field>
        <Field label="Assignee">
          <Select value={form.assignee} onChange={set('assignee')} placeholder="Unassigned" options={members.map((m) => ({ value: m._id, label: m.name }))} />
        </Field>
        <Field label="Due date">
          <input type="date" className="input" value={form.dueDate} onChange={set('dueDate')} />
        </Field>
        <Field label="Sprint">
          <Select value={form.sprint} onChange={set('sprint')} placeholder="Backlog" options={sprints.map((s) => ({ value: s._id, label: `${s.name}${s.status === 'ACTIVE' ? ' (active)' : ''}` }))} />
        </Field>
        <Field label="Story points">
          <input type="number" min="0" max="100" className="input" value={form.storyPoints} onChange={set('storyPoints')} />
        </Field>
        <Field label="Parent ticket" required={form.type === 'SUBTASK'}>
          <Select value={form.parent} onChange={set('parent')} placeholder="None" options={parents.map((p) => ({ value: p._id, label: `${p.key} – ${p.title}` }))} />
        </Field>
        <Field label="Labels" hint="Comma separated">
          <input className="input" value={form.labels} onChange={set('labels')} placeholder="backend, auth" />
        </Field>
      </form>
    </Modal>
  );
}
