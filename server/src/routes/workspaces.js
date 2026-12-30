import { Router } from 'express';
import { z } from 'zod';
import Workspace from '../models/Workspace.js';
import User from '../models/User.js';
import Invitation from '../models/Invitation.js';
import { validate } from '../middleware/validate.js';
import { withWorkspace, requireRole } from '../middleware/auth.js';
import { ApiError, forbidden, notFound } from '../utils/ApiError.js';
import { ROLE_LIST, PRIORITIES } from '../utils/constants.js';
import { escapeRegex, USER_FIELDS } from '../utils/helpers.js';
import { logActivity } from '../utils/activity.js';
import { notify } from '../utils/notify.js';
import { userWorkspaces } from './auth.js';

const router = Router();

router.get('/', async (req, res) => res.json({ workspaces: await userWorkspaces(req.user._id) }));

router.post(
  '/',
  validate(z.object({ name: z.string().trim().min(2).max(80), description: z.string().max(500).optional() })),
  async (req, res) => {
    const ws = await Workspace.create({
      ...req.body,
      owner: req.user._id,
      members: [{ user: req.user._id, role: 'ADMIN' }],
    });
    await logActivity({
      workspace: ws._id,
      actor: req.user._id,
      entityType: 'WORKSPACE',
      entityId: ws._id,
      action: 'CREATED',
      message: `${req.user.name} created workspace "${ws.name}"`,
    });
    res.status(201).json({ workspace: ws, workspaces: await userWorkspaces(req.user._id) });
  }
);

// ---- Current workspace ----
const current = Router();
current.use(withWorkspace);

current.get('/', async (req, res) => {
  await req.workspace.populate('owner', USER_FIELDS);
  res.json({ workspace: req.workspace, role: req.role });
});

current.patch(
  '/',
  requireRole('ADMIN'),
  validate(
    z.object({
      name: z.string().trim().min(2).max(80).optional(),
      description: z.string().max(500).optional(),
      settings: z
        .object({
          timezone: z.string().max(60).optional(),
          defaultIssuePriority: z.enum(PRIORITIES).optional(),
          requireCmrForProduction: z.boolean().optional(),
        })
        .optional(),
    })
  ),
  async (req, res) => {
    const { settings, ...rest } = req.body;
    Object.assign(req.workspace, rest);
    if (settings) Object.assign(req.workspace.settings, settings);
    await req.workspace.save();
    await logActivity({
      workspace: req.workspace._id,
      actor: req.user._id,
      entityType: 'WORKSPACE',
      entityId: req.workspace._id,
      action: 'UPDATED',
      message: `${req.user.name} updated workspace settings`,
    });
    res.json({ workspace: req.workspace });
  }
);

current.get('/members', async (req, res) => {
  await req.workspace.populate('members.user', `${USER_FIELDS} lastLoginAt isActive`);
  let members = req.workspace.members.filter((m) => m.user);
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    members = members.filter((m) => rx.test(m.user.name) || rx.test(m.user.email));
  }
  if (req.query.role) members = members.filter((m) => m.role === req.query.role);
  if (req.query.active === 'true') members = members.filter((m) => m.status === 'ACTIVE');
  res.json({
    members: members.map((m) => ({ ...m.toObject(), isOwner: String(m.user._id) === String(req.workspace.owner) })),
  });
});

current.get('/invitations', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const invitations = await Invitation.find({ workspace: req.workspace._id, status: 'PENDING' })
    .populate('invitedBy', 'name')
    .sort('-createdAt');
  res.json({ invitations });
});

current.post(
  '/invitations',
  requireRole('ADMIN', 'MANAGER'),
  validate(z.object({ email: z.string().trim().email(), role: z.enum(ROLE_LIST).default('DEVELOPER') })),
  async (req, res) => {
    const email = req.body.email.toLowerCase();
    if (req.body.role === 'ADMIN' && req.role !== 'ADMIN') throw forbidden('Only admins can invite admins');
    const user = await User.findOne({ email });
    if (user) {
      if (req.workspace.members.some((m) => String(m.user) === String(user._id))) {
        throw new ApiError(409, 'This user is already a member');
      }
      req.workspace.members.push({ user: user._id, role: req.body.role });
      await req.workspace.save();
      await notify({
        users: [user._id],
        workspace: req.workspace._id,
        type: 'WORKSPACE_INVITE',
        title: `You were added to ${req.workspace.name}`,
        message: `${req.user.name} added you as ${req.body.role}`,
        link: '/',
        actor: req.user._id,
      });
      await logActivity({
        workspace: req.workspace._id,
        actor: req.user._id,
        entityType: 'WORKSPACE',
        entityId: req.workspace._id,
        action: 'MEMBER_ADDED',
        message: `${req.user.name} added ${user.name} as ${req.body.role}`,
      });
      return res.status(201).json({ added: true, message: `${user.name} added to the workspace` });
    }
    const existing = await Invitation.findOne({ workspace: req.workspace._id, email, status: 'PENDING' });
    if (existing) throw new ApiError(409, 'An invitation is already pending for this email');
    const invitation = await Invitation.create({ workspace: req.workspace._id, email, role: req.body.role, invitedBy: req.user._id });
    await logActivity({
      workspace: req.workspace._id,
      actor: req.user._id,
      entityType: 'WORKSPACE',
      entityId: req.workspace._id,
      action: 'MEMBER_INVITED',
      message: `${req.user.name} invited ${email} as ${req.body.role}`,
    });
    res.status(201).json({
      added: false,
      invitation,
      message: `Invitation created. ${email} will join automatically after signing up.`,
    });
  }
);

current.delete('/invitations/:id', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const inv = await Invitation.findOneAndUpdate(
    { _id: req.params.id, workspace: req.workspace._id, status: 'PENDING' },
    { status: 'REVOKED' }
  );
  if (!inv) throw notFound('Invitation');
  res.json({ message: 'Invitation revoked' });
});

function findMember(req) {
  const member = req.workspace.members.find((m) => String(m.user) === req.params.userId);
  if (!member) throw notFound('Member');
  if (String(member.user) === String(req.workspace.owner)) throw forbidden('The workspace owner cannot be modified');
  if (String(member.user) === String(req.user._id)) throw forbidden('You cannot modify your own membership');
  return member;
}

current.patch(
  '/members/:userId',
  requireRole('ADMIN'),
  validate(z.object({ role: z.enum(ROLE_LIST).optional(), status: z.enum(['ACTIVE', 'DEACTIVATED']).optional() })),
  async (req, res) => {
    const member = findMember(req);
    const target = await User.findById(member.user).select('name');
    const changes = [];
    if (req.body.role && req.body.role !== member.role) {
      changes.push(`role ${member.role} → ${req.body.role}`);
      member.role = req.body.role;
    }
    if (req.body.status && req.body.status !== member.status) {
      changes.push(req.body.status === 'ACTIVE' ? 'reactivated' : 'deactivated');
      member.status = req.body.status;
    }
    await req.workspace.save();
    if (changes.length) {
      await logActivity({
        workspace: req.workspace._id,
        actor: req.user._id,
        entityType: 'WORKSPACE',
        entityId: req.workspace._id,
        action: 'MEMBER_UPDATED',
        message: `${req.user.name} updated ${target?.name}: ${changes.join(', ')}`,
      });
    }
    res.json({ member });
  }
);

current.delete('/members/:userId', requireRole('ADMIN'), async (req, res) => {
  const member = findMember(req);
  const target = await User.findById(member.user).select('name');
  req.workspace.members = req.workspace.members.filter((m) => m !== member);
  await req.workspace.save();
  await logActivity({
    workspace: req.workspace._id,
    actor: req.user._id,
    entityType: 'WORKSPACE',
    entityId: req.workspace._id,
    action: 'MEMBER_REMOVED',
    message: `${req.user.name} removed ${target?.name} from the workspace`,
  });
  res.json({ message: 'Member removed' });
});

router.use('/current', current);

export default router;
