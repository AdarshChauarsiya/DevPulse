import mongoose from 'mongoose';

export const attachmentSchema = new mongoose.Schema({
  name: String,
  url: String,
  size: Number,
  mimeType: String,
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  uploadedAt: { type: Date, default: Date.now },
});
