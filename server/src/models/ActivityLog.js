import mongoose from 'mongoose';

const activitySchema = new mongoose.Schema(
  {
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    entityType: {
      type: String,
      enum: ['USER', 'WORKSPACE', 'PROJECT', 'ISSUE', 'SPRINT', 'REQUEST', 'DEPLOYMENT', 'COMMENT'],
      required: true,
    },
    entityId: mongoose.Schema.Types.ObjectId,
    entityKey: String,
    action: { type: String, required: true },
    message: { type: String, required: true },
    meta: mongoose.Schema.Types.Mixed,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

activitySchema.index({ workspace: 1, createdAt: -1 });
activitySchema.index({ workspace: 1, entityType: 1, entityId: 1, createdAt: -1 });
activitySchema.index({ workspace: 1, actor: 1, createdAt: -1 });
// Project pages look up activity for all of a project's tickets by key prefix ("TEAM-").
activitySchema.index({ workspace: 1, entityKey: 1, createdAt: -1 });

// Audit logs are append-only.
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  activitySchema.pre(op, function block() {
    throw new Error('Activity logs are immutable');
  });
}

export default mongoose.model('ActivityLog', activitySchema);
