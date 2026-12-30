import mongoose from 'mongoose';
import Counter from '../models/Counter.js';

export const escapeRegex = (s = '') => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const isId = (v) => mongoose.isValidObjectId(v);
export const sameId = (a, b) => !!a && !!b && String(a._id ?? a) === String(b._id ?? b);

export function paginate(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(500, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

export const pageResult = (items, total, { page, limit }) => ({
  items,
  total,
  page,
  limit,
  pages: Math.max(1, Math.ceil(total / limit)),
});

export async function nextSeq(key, start = 0) {
  const doc = await Counter.findOneAndUpdate(
    { _id: key },
    [{ $set: { seq: { $add: [{ $ifNull: ['$seq', start] }, 1] } } }],
    { upsert: true, new: true }
  );
  return doc.seq;
}

export const USER_FIELDS = 'name email avatar title';
