import mongoose from 'mongoose';
import { ENVIRONMENTS, DEPLOYMENT_STATUSES, ROLLBACK_STATUSES } from '../utils/constants.js';

const deploymentSchema = new mongoose.Schema(
  {
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    key: { type: String, required: true },
    request: { type: mongoose.Schema.Types.ObjectId, ref: 'Request' },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project' },
    service: { type: String, default: '', maxlength: 200 },
    environment: { type: String, enum: ENVIRONMENTS, required: true },
    version: { type: String, required: true, maxlength: 50 },
    status: { type: String, enum: DEPLOYMENT_STATUSES, default: 'PLANNED' },
    rollbackStatus: { type: String, enum: ROLLBACK_STATUSES, default: 'NOT_REQUIRED' },
    notes: { type: String, default: '', maxlength: 5000 },
    deployedAt: Date,
    deployedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    history: [
      {
        status: String,
        rollbackStatus: String,
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        note: String,
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

deploymentSchema.index({ workspace: 1, createdAt: -1 });
deploymentSchema.index({ workspace: 1, request: 1 });

export default mongoose.model('Deployment', deploymentSchema);
