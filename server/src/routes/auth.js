import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import Invitation from '../models/Invitation.js';
import { validate } from '../middleware/validate.js';
import { protect, signToken } from '../middleware/auth.js';
import { ApiError } from '../utils/ApiError.js';
import { config } from '../config.js';
import { logActivity } from '../utils/activity.js';

const router = Router();

const password = z.string().min(8, 'Password must be at least 8 characters').max(100);

export async function userWorkspaces(userId) {
  const list = await Workspace.find({ 'members.user': userId }).select('name description owner members').lean();
  return list
    .map((ws) => {
      const m = ws.members.find((x) => String(x.user) === String(userId));
      return { _id: ws._id, name: ws.name, description: ws.description, role: m.role, status: m.status, memberCount: ws.members.length };
    })
    .filter((w) => w.status === 'ACTIVE');
}

async function acceptPendingInvites(user) {
  const invites = await Invitation.find({ email: user.email, status: 'PENDING' });
  for (const inv of invites) {
    await Workspace.updateOne(
      { _id: inv.workspace, 'members.user': { $ne: user._id } },
      { $push: { members: { user: user._id, role: inv.role } } }
    );
    inv.status = 'ACCEPTED';
    await inv.save();
    await logActivity({
      workspace: inv.workspace,
      actor: user._id,
      entityType: 'WORKSPACE',
      entityId: inv.workspace,
      action: 'MEMBER_JOINED',
      message: `${user.name} joined the workspace as ${inv.role}`,
    });
  }
}

router.post(
  '/register',
  validate(z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().email(), password })),
  async (req, res) => {
    const exists = await User.exists({ email: req.body.email.toLowerCase() });
    if (exists) throw new ApiError(409, 'An account with this email already exists');
    const user = await User.create(req.body);
    await acceptPendingInvites(user);
    res.status(201).json({ token: signToken(user), user, workspaces: await userWorkspaces(user._id) });
  }
);

router.post('/login', validate(z.object({ email: z.string().trim().email(), password: z.string().min(1) })), async (req, res) => {
  const user = await User.findOne({ email: req.body.email.toLowerCase() }).select('+password');
  if (!user || !(await user.comparePassword(req.body.password))) throw new ApiError(401, 'Invalid email or password');
  if (!user.isActive) throw new ApiError(403, 'Your account has been deactivated. Contact an administrator.');
  user.lastLoginAt = new Date();
  await user.save();
  await acceptPendingInvites(user);
  res.json({ token: signToken(user), user, workspaces: await userWorkspaces(user._id) });
});

router.get('/me', protect, async (req, res) => {
  res.json({ user: req.user, workspaces: await userWorkspaces(req.user._id) });
});

router.post('/logout', protect, (_req, res) => res.json({ message: 'Logged out' }));

router.post('/forgot-password', validate(z.object({ email: z.string().trim().email() })), async (req, res) => {
  const user = await User.findOne({ email: req.body.email.toLowerCase() });
  const response = { message: 'If an account exists for this email, a reset link has been generated.' };
  if (user) {
    const raw = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = crypto.createHash('sha256').update(raw).digest('hex');
    user.resetPasswordExpires = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();
    const resetUrl = `${config.clientUrls[0]}/reset-password/${raw}`;
    console.log(`[auth] Password reset link for ${user.email}: ${resetUrl}`);
    // No email service is configured; in demo mode the link is returned directly.
    if (config.showResetLink) response.resetUrl = resetUrl;
  }
  res.json(response);
});

router.post('/reset-password', validate(z.object({ token: z.string().min(10), password })), async (req, res) => {
  const hashed = crypto.createHash('sha256').update(req.body.token).digest('hex');
  const user = await User.findOne({ resetPasswordToken: hashed, resetPasswordExpires: { $gt: new Date() } });
  if (!user) throw new ApiError(400, 'Reset link is invalid or has expired');
  user.password = req.body.password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  await user.save();
  res.json({ message: 'Password updated. You can now log in.' });
});

export default router;
