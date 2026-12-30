import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Paperclip, Trash2, Upload, FileText } from 'lucide-react';
import { api, errMsg, fileUrl } from '../lib/api';
import { fileSize, timeAgo } from '../lib/utils';
import { Button } from './ui';

export default function Attachments({ endpoint, attachments = [], onChange, canUpload = true }) {
  const ref = useRef(null);
  const [uploading, setUploading] = useState(false);

  const upload = async (files) => {
    if (!files?.length) return;
    const form = new FormData();
    [...files].forEach((f) => form.append('files', f));
    setUploading(true);
    try {
      await api.post(`${endpoint}/attachments`, form);
      toast.success('Uploaded');
      onChange?.();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setUploading(false);
      if (ref.current) ref.current.value = '';
    }
  };

  const remove = async (id) => {
    if (!confirm('Remove this attachment?')) return;
    try {
      await api.delete(`${endpoint}/attachments/${id}`);
      onChange?.();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
          <Paperclip className="h-4 w-4" /> Attachments ({attachments.length})
        </h3>
        {canUpload && (
          <>
            <input ref={ref} type="file" multiple hidden onChange={(e) => upload(e.target.files)} />
            <Button size="sm" variant="secondary" icon={Upload} loading={uploading} onClick={() => ref.current?.click()}>Upload</Button>
          </>
        )}
      </div>
      {attachments.length === 0 ? (
        <p className="text-sm text-slate-400">No files attached. Max 10 MB per file.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {attachments.map((a) => (
            <li key={a._id} className="group flex items-center gap-2 rounded-lg border border-slate-200 p-2">
              {a.mimeType?.startsWith('image/') ? (
                <img src={fileUrl(a.url)} alt="" className="h-9 w-9 rounded object-cover" />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded bg-slate-100">
                  <FileText className="h-4 w-4 text-slate-500" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <a href={fileUrl(a.url)} target="_blank" rel="noreferrer" className="block truncate text-sm font-medium text-brand-700 hover:underline">{a.name}</a>
                <p className="text-[11px] text-slate-400">
                  {fileSize(a.size)} · {a.uploadedBy?.name} · {timeAgo(a.uploadedAt)}
                </p>
              </div>
              <button onClick={() => remove(a._id)} className="hidden rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 group-hover:block">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
