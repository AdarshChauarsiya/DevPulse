import mongoose from 'mongoose';
import { SPRINT_STATUSES } from '../utils/constants.js';

const sprintSchema = new mongoose.Schema(
  {
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    goal: { type: String, default: '', maxlength: 1000 },
    startDate: Date,
    endDate: Date,
    status: { type: String, enum: SPRINT_STATUSES, default: 'PLANNED' },
    startedAt: Date,
    completedAt: Date,
    summary: {
      totalIssues: Number,
      completedIssues: Number,
      totalPoints: Number,
      completedPoints: Number,
      carriedOver: Number,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

sprintSchema.index({ workspace: 1, project: 1, status: 1 });

export default mongoose.model('Sprint', sprintSchema);
