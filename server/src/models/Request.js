import mongoose from 'mongoose';
import { REQUEST_TYPES, REQUEST_STATUSES, ENVIRONMENTS, PRIORITIES, RISK_LEVELS } from '../utils/constants.js';
import { attachmentSchema } from './_attachment.js';

const ref = (model) => ({ type: mongoose.Schema.Types.ObjectId, ref: model });

/** Every status change and approval decision is appended here and never removed (permanent audit trail). */
const timelineSchema = new mongoose.Schema({
  action: { type: String, required: true },
  fromStatus: String,
  toStatus: String,
  by: ref('User'),
  role: String,
  comment: String,
  isDecision: { type: Boolean, default: false },
  at: { type: Date, default: Date.now },
});

const requestSchema = new mongoose.Schema(
  {
    workspace: { ...ref('Workspace'), required: true },
    type: { type: String, enum: REQUEST_TYPES, required: true },
    key: { type: String, required: true },
    number: { type: Number, required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 20000 },
    justification: { type: String, default: '', maxlength: 5000 },
    category: { type: String, default: 'OTHER' },
    environment: { type: String, enum: ENVIRONMENTS, default: 'DEV' },
    priority: { type: String, enum: PRIORITIES, default: 'MEDIUM' },
    status: { type: String, enum: REQUEST_STATUSES, default: 'PENDING_APPROVAL' },
    affectedService: { type: String, default: '', maxlength: 200 },
    project: ref('Project'),
    requester: { ...ref('User'), required: true },
    reviewer: ref('User'),
    assignee: ref('User'),
    requestedDate: Date,

    // CMR specific
    riskLevel: { type: String, enum: RISK_LEVELS },
    impactLevel: { type: String, enum: RISK_LEVELS },
    implementationPlan: { type: String, default: '', maxlength: 10000 },
    rollbackPlan: { type: String, default: '', maxlength: 10000 },
    testingPlan: { type: String, default: '', maxlength: 10000 },
    rollbackInfo: { type: String, default: '', maxlength: 5000 },
    deploymentNotes: { type: String, default: '', maxlength: 5000 },

    // Infra specific
    resourceRequirements: { type: String, default: '', maxlength: 5000 },
    additionalInfo: { type: String, default: '', maxlength: 5000 },

    // MCR specific
    reason: { type: String, default: '', maxlength: 5000 },
    currentValue: { type: String, default: '', maxlength: 2000 },
    proposedValue: { type: String, default: '', maxlength: 2000 },

    implementationNotes: { type: String, default: '', maxlength: 10000 },
    verificationNotes: { type: String, default: '', maxlength: 10000 },

    linkedIssues: [ref('Issue')],
    attachments: [attachmentSchema],
    timeline: [timelineSchema],
    decidedAt: Date,
    closedAt: Date,
  },
  { timestamps: true }
);

requestSchema.index({ workspace: 1, key: 1 }, { unique: true });
requestSchema.index({ workspace: 1, type: 1, status: 1, createdAt: -1 });
requestSchema.index({ workspace: 1, requester: 1 });
requestSchema.index({ workspace: 1, 'timeline.isDecision': 1 });

export default mongoose.model('Request', requestSchema);
