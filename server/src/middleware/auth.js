import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import { ApiError, forbidden } from '../utils/ApiError.js';
import { isId } from '../utils/helpers.js';

export const signToken = (user) => jwt.sign({ id: String(user._id) }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

export async function protect(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new ApiError(401, 'Authentication required'));
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return next(new ApiError(401, 'Session expired, please log in again'));
  }
  const user = await User.findById(payload.id);
  if (!user || !user.isActive) return next(new ApiError(401, 'Account not found or deactivated'));
  req.user = user;
  next();
}

/** Resolves the active workspace from the x-workspace-id header and the caller's role inside it. */
export async function withWorkspace(req, _res, next) {
  const wsId = req.headers['x-workspace-id'];
  if (!isId(wsId)) return next(new ApiError(400, 'Select a workspace first'));
  const workspace = await Workspace.findById(wsId);
  if (!workspace) return next(new ApiError(404, 'Workspace not found'));
  const member = workspace.members.find((m) => String(m.user) === String(req.user._id));
  if (!member) return next(forbidden('You are not a member of this workspace'));
  if (member.status !== 'ACTIVE') return next(forbidden('Your access to this workspace has been deactivated'));
  req.workspace = workspace;
  req.role = member.role;
  next();
}

export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.role) ? next() : next(forbidden(`Requires role: ${roles.join(' or ')}`));
