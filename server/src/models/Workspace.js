import mongoose from 'mongoose';
import { ROLE_LIST, PRIORITIES } from '../utils/constants.js';

const memberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ROLE_LIST, default: 'DEVELOPER' },
    status: { type: String, enum: ['ACTIVE', 'DEACTIVATED'], default: 'ACTIVE' },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const workspaceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', maxlength: 500 },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    members: [memberSchema],
    settings: {
      timezone: { type: String, default: 'Asia/Kolkata' },
      defaultIssuePriority: { type: String, enum: PRIORITIES, default: 'MEDIUM' },
      requireCmrForProduction: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

workspaceSchema.index({ 'members.user': 1 });

export default mongoose.model('Workspace', workspaceSchema);
