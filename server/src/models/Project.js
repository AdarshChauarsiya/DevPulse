import mongoose from 'mongoose';
import { PROJECT_STATUSES, PRIORITIES } from '../utils/constants.js';

const projectSchema = new mongoose.Schema(
  {
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    key: { type: String, required: true, uppercase: true, trim: true, match: /^[A-Z][A-Z0-9]{1,9}$/ },
    description: { type: String, default: '', maxlength: 5000 },
    lead: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    startDate: Date,
    deadline: Date,
    status: { type: String, enum: PROJECT_STATUSES, default: 'ACTIVE' },
    priority: { type: String, enum: PRIORITIES, default: 'MEDIUM' },
    color: { type: String, default: '#6366f1' },
    archived: { type: Boolean, default: false },
    issueCounter: { type: Number, default: 100 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

projectSchema.index({ workspace: 1, key: 1 }, { unique: true });
projectSchema.index({ workspace: 1, archived: 1 });

export default mongoose.model('Project', projectSchema);
