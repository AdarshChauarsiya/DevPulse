import { Router } from 'express';
import { z } from 'zod';
import User from '../models/User.js';
import { validate } from '../middleware/validate.js';
import { imageUpload, fileUrl } from '../middleware/upload.js';
import { ApiError } from '../utils/ApiError.js';

const router = Router();

router.patch(
  '/me',
  validate(
    z.object({
      name: z.string().trim().min(2).max(80).optional(),
      title: z.string().max(80).optional(),
      phone: z.string().max(30).optional(),
      bio: z.string().max(500).optional(),
    })
  ),
  async (req, res) => {
    Object.assign(req.user, req.body);
    await req.user.save();
    res.json({ user: req.user });
  }
);

router.post('/me/avatar', imageUpload.single('avatar'), async (req, res) => {
  if (!req.file) throw new ApiError(400, 'No image uploaded');
  req.user.avatar = fileUrl(req.file.filename);
  await req.user.save();
  res.json({ user: req.user });
});

router.delete('/me/avatar', async (req, res) => {
  req.user.avatar = '';
  await req.user.save();
  res.json({ user: req.user });
});

router.post(
  '/me/password',
  validate(z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8, 'Password must be at least 8 characters').max(100) })),
  async (req, res) => {
    const user = await User.findById(req.user._id).select('+password');
    if (!(await user.comparePassword(req.body.currentPassword))) throw new ApiError(400, 'Current password is incorrect');
    user.password = req.body.newPassword;
    await user.save();
    res.json({ message: 'Password changed successfully' });
  }
);

export default router;
