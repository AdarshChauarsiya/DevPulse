import mongoose from 'mongoose';
import { ROLE_LIST } from '../utils/constants.js';

const invitationSchema = new mongoose.Schema(
  {
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    role: { type: String, enum: ROLE_LIST, default: 'DEVELOPER' },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    status: { type: String, enum: ['PENDING', 'ACCEPTED', 'REVOKED'], default: 'PENDING' },
  },
  { timestamps: true }
);

invitationSchema.index({ email: 1, status: 1 });
invitationSchema.index({ workspace: 1, email: 1 });

export default mongoose.model('Invitation', invitationSchema);
