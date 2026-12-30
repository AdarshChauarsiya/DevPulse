import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Modal, Button, Field, Select } from './ui';
import { api, errMsg } from '../lib/api';
import { useFetch, useMembers } from '../lib/hooks';
import { useAuth } from '../store/authStore';
import { CATEGORIES, ENVIRONMENTS, PRIORITIES, RISK_LEVELS, REQUEST_TYPES } from '../lib/constants';
import { toInputDate } from '../lib/utils';

const blank = {
  title: '', description: '', justification: '', category: '', environment: 'DEV', priority: 'MEDIUM', affectedService: '', project: '',
  reviewer: '', assignee: '', requestedDate: '', riskLevel: '', impactLevel: '', implementationPlan: '', rollbackPlan: '', testingPlan: '',
  resourceRequirements: '', additionalInfo: '', reason: '', currentValue: '', proposedValue: '', linkedIssues: [],
};

export default function RequestFormModal({ open, onClose, type, request, onSaved }) {
  const me = useAuth((s) => s.user);
  const members = useMembers();
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const { data: projData } = useFetch('/projects', {}, { enabled: open });
  const { data: issueData } = useFetch('/issues', { project: form.project, limit: 200 }, { enabled: open && !!form.project && type === 'CMR' });

  useEffect(() => {
    if (!open) return;
    if (request) {
      const f = { ...blank };
      for (const k of Object.keys(blank)) {
        const v = request[k];
        f[k] = k === 'requestedDate' ? toInputDate(v) : k === 'linkedIssues' ? (v || []).map((i) => i._id || i) : v?._id ?? v ?? '';
      }
      setForm(f);
    } else setForm({ ...blank, category: type === 'CMR' ? 'FEATURE_RELEASE' : type === 'MCR' ? 'CONFIGURATION' : '' });
  }, [open, request, type]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    setSaving(true);
    const payload = Object.fromEntries(Object.entries(form).filter(([k, v]) => !(v === '' && ['riskLevel', 'impactLevel', 'category'].includes(k))));
    try {
      const { data } = request ? await api.patch(`/requests/${request._id}`, payload) : await api.post('/requests', { ...payload, type });
      toast.success(request ? 'Request updated' : `${data.request.key} submitted for approval`);
      onSaved?.(data.request);
      onClose();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const reviewers = members.filter((m) => ['ADMIN', 'MANAGER'].includes(m.role) && m._id !== (request?.requester?._id || me?._id));
  const isCMR = type === 'CMR';
  const isInfra = type === 'INFRA';
  const isMCR = type === 'MCR';

  return (
    <Modal open={open} onClose={onClose} size="xl" title={request ? `Edit ${request.key}` : `New ${REQUEST_TYPES[type].name}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving}>{request ? 'Save changes' : 'Submit for approval'}</Button></>}>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label={isCMR ? 'Change title' : 'Request title'} required className="md:col-span-3">
          <input className="input" value={form.title} onChange={set('title')} autoFocus
            placeholder={isCMR ? 'e.g. Release payment reminder scheduler to production' : isInfra ? 'e.g. Redis instance for job queue' : 'e.g. Increase API timeout to 30s'} />
        </Field>
        <Field label={isInfra ? 'Infrastructure category' : isMCR ? 'Change type' : 'Change category'} required={isInfra}>
          <Select value={form.category} onChange={set('category')} placeholder={isInfra ? 'Select category' : undefined} options={CATEGORIES[type]} />
        </Field>
        <Field label="Environment" required><Select value={form.environment} onChange={set('environment')} options={ENVIRONMENTS} /></Field>
        <Field label="Priority"><Select value={form.priority} onChange={set('priority')} options={PRIORITIES} /></Field>

        {(isCMR || isMCR) && (
          <Field label="Affected service" required={isMCR}><input className="input" value={form.affectedService} onChange={set('affectedService')} placeholder="e.g. payments-service" /></Field>
        )}
        <Field label={isCMR ? 'Requested deployment date' : 'Required date'}><input type="date" className="input" value={form.requestedDate} onChange={set('requestedDate')} /></Field>
        <Field label="Project"><Select value={form.project} onChange={set('project')} placeholder="None" options={(projData?.projects || []).map((p) => ({ value: p._id, label: `${p.key} – ${p.name}` }))} /></Field>
        {isCMR && (
          <>
            <Field label="Risk level" required><Select value={form.riskLevel} onChange={set('riskLevel')} placeholder="Select" options={RISK_LEVELS} /></Field>
            <Field label="Impact level" required><Select value={form.impactLevel} onChange={set('impactLevel')} placeholder="Select" options={RISK_LEVELS} /></Field>
          </>
        )}
        <Field label="Preferred reviewer" hint="Leave empty to notify all managers">
          <Select value={form.reviewer} onChange={set('reviewer')} placeholder="Any manager" options={reviewers.map((m) => ({ value: m._id, label: m.name }))} />
        </Field>
        {isMCR && (
          <Field label="Implementation owner"><Select value={form.assignee} onChange={set('assignee')} placeholder="Assign later" options={members.map((m) => ({ value: m._id, label: m.name }))} /></Field>
        )}

        <Field label={isCMR ? 'Change description' : 'Description'} className="md:col-span-3">
          <textarea className="input" rows={3} value={form.description} onChange={set('description')} />
        </Field>
        {!isMCR && (
          <Field label="Business justification" required className="md:col-span-3">
            <textarea className="input" rows={2} value={form.justification} onChange={set('justification')} placeholder="Why is this change needed? What is the business impact?" />
          </Field>
        )}
        {isMCR && (
          <>
            <Field label="Reason for change" required className="md:col-span-3"><textarea className="input" rows={2} value={form.reason} onChange={set('reason')} /></Field>
            <Field label="Current value" className="md:col-span-1"><input className="input font-mono text-xs" value={form.currentValue} onChange={set('currentValue')} placeholder="PG_TIMEOUT_MS=15000" /></Field>
            <Field label="Proposed value" className="md:col-span-2"><input className="input font-mono text-xs" value={form.proposedValue} onChange={set('proposedValue')} placeholder="PG_TIMEOUT_MS=30000" /></Field>
          </>
        )}
        {isInfra && (
          <>
            <Field label="Resource requirements" required className="md:col-span-3">
              <textarea className="input" rows={3} value={form.resourceRequirements} onChange={set('resourceRequirements')} placeholder="Size, version, region, access rules, retention…" />
            </Field>
            <Field label="Additional information" className="md:col-span-3"><textarea className="input" rows={2} value={form.additionalInfo} onChange={set('additionalInfo')} /></Field>
          </>
        )}
        {isCMR && (
          <>
            <Field label="Implementation plan" required className="md:col-span-3"><textarea className="input" rows={3} value={form.implementationPlan} onChange={set('implementationPlan')} placeholder="Step-by-step deployment plan" /></Field>
            <Field label="Rollback plan" required className="md:col-span-3 lg:col-span-1"><textarea className="input" rows={3} value={form.rollbackPlan} onChange={set('rollbackPlan')} /></Field>
            <Field label="Testing plan" required className="md:col-span-3 lg:col-span-2"><textarea className="input" rows={3} value={form.testingPlan} onChange={set('testingPlan')} /></Field>
            {form.project && (
              <Field label="Linked development tickets" className="md:col-span-3" hint="Hold ⌘/Ctrl to select several">
                <select multiple className="input h-28" value={form.linkedIssues} onChange={(e) => setForm({ ...form, linkedIssues: [...e.target.selectedOptions].map((o) => o.value) })}>
                  {(issueData?.items || []).map((i) => <option key={i._id} value={i._id}>{i.key} – {i.title}</option>)}
                </select>
              </Field>
            )}
          </>
        )}
      </div>
      {!request && <p className="mt-3 text-xs text-slate-500">Supporting attachments can be added from the request page after submission.</p>}
    </Modal>
  );
}
