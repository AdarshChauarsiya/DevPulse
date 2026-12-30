import mongoose from 'mongoose';
import { ISSUE_TYPES, ISSUE_STATUSES, PRIORITIES, LINK_TYPES } from '../utils/constants.js';
import { attachmentSchema } from './_attachment.js';

const ref = (model) => ({ type: mongoose.Schema.Types.ObjectId, ref: model });

const issueSchema = new mongoose.Schema(
  {
    workspace: { ...ref('Workspace'), required: true },
    project: { ...ref('Project'), required: true },
    key: { type: String, required: true },
    number: { type: Number, required: true },
    type: { type: String, enum: ISSUE_TYPES, default: 'TASK' },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 20000 },
    status: { type: String, enum: ISSUE_STATUSES, default: 'TODO' },
    priority: { type: String, enum: PRIORITIES, default: 'MEDIUM' },
    assignee: ref('User'),
    reporter: { ...ref('User'), required: true },
    dueDate: Date,
    labels: [{ type: String, trim: true, maxlength: 30 }],
    storyPoints: { type: Number, min: 0, max: 100 },
    sprint: ref('Sprint'),
    parent: ref('Issue'),
    linkedRequest: ref('Request'),
    links: [{ type: { type: String, enum: LINK_TYPES, default: 'RELATES_TO' }, issue: ref('Issue') }],
    attachments: [attachmentSchema],
    order: { type: Number, default: 0 },
    completedAt: Date,
    dueSoonNotified: { type: Boolean, default: false },
    overdueNotified: { type: Boolean, default: false },
  },
  { timestamps: true }
);

issueSchema.index({ workspace: 1, key: 1 }, { unique: true });
issueSchema.index({ workspace: 1, project: 1, status: 1, order: 1 });
issueSchema.index({ workspace: 1, assignee: 1, status: 1 });
issueSchema.index({ workspace: 1, sprint: 1 });
issueSchema.index({ workspace: 1, createdAt: -1 });
issueSchema.index({ dueDate: 1, status: 1 });

export default mongoose.model('Issue', issueSchema);
