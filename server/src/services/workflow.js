import { MANAGER_ROLES } from '../utils/constants.js';
import { sameId } from '../utils/helpers.js';

/**
 * Request workflow (CMR / INFRA / MCR).
 *
 *   PENDING_APPROVAL --approve--> APPROVED --start--> IN_PROGRESS --submit_verification--> VERIFICATION
 *        |  \--reject--> REJECTED                                                          |   \--fail_verification--> IN_PROGRESS
 *        \--request_changes--> CHANGES_REQUESTED --resubmit--> PENDING_APPROVAL             \--verify--> VERIFIED --close--> CLOSED
 */
export const ACTIONS = {
  approve: { label: 'Approve', from: ['PENDING_APPROVAL'], to: 'APPROVED', decision: true },
  reject: { label: 'Reject', from: ['PENDING_APPROVAL'], to: 'REJECTED', decision: true, requireComment: true },
  request_changes: {
    label: 'Request changes',
    from: ['PENDING_APPROVAL'],
    to: 'CHANGES_REQUESTED',
    decision: true,
    requireComment: true,
  },
  resubmit: { label: 'Resubmit for approval', from: ['CHANGES_REQUESTED'], to: 'PENDING_APPROVAL' },
  start: { label: 'Start implementation', from: ['APPROVED'], to: 'IN_PROGRESS' },
  submit_verification: { label: 'Mark implemented', from: ['IN_PROGRESS'], to: 'VERIFICATION' },
  verify: { label: 'Verify', from: ['VERIFICATION'], to: 'VERIFIED' },
  fail_verification: { label: 'Fail verification', from: ['VERIFICATION'], to: 'IN_PROGRESS', requireComment: true },
  close: { label: 'Confirm & close', from: ['VERIFIED'], to: 'CLOSED' },
};

const isManager = (role) => MANAGER_ROLES.includes(role);

/** Returns null when allowed, or a human readable reason when not. */
export function denialReason(actionName, request, user, role) {
  const action = ACTIONS[actionName];
  if (!action) return 'Unknown action';
  if (!action.from.includes(request.status)) return `Cannot ${action.label.toLowerCase()} a request in ${request.status} status`;

  const isRequester = sameId(request.requester, user);
  const isAssignee = sameId(request.assignee, user);
  const isReviewer = sameId(request.reviewer, user);
  const t = request.type;

  if (action.decision) {
    if (isRequester) return 'You cannot approve, reject or review your own request';
    if (!isManager(role)) return 'Only Admins and Engineering Managers can make approval decisions';
    return null;
  }

  switch (actionName) {
    case 'resubmit':
      return isRequester ? null : 'Only the requester can resubmit';
    case 'start':
    case 'submit_verification':
      if (t === 'INFRA') return role === 'DEVOPS' || role === 'ADMIN' || isAssignee ? null : 'Only the Infra team can implement infrastructure requests';
      return isRequester || isAssignee || isManager(role) ? null : 'Only the requester, implementation owner or a manager can do this';
    case 'verify':
    case 'fail_verification':
      if (t === 'CMR') {
        if (role === 'QA' || isManager(role)) return null;
        return 'Only QA Engineers or managers can verify a CMR';
      }
      if (t === 'INFRA') return isRequester || isManager(role) ? null : 'Only the requester or a manager can verify';
      return isRequester || role === 'QA' || isManager(role) ? null : 'Only the requester, QA or a manager can verify';
    case 'close':
      if (t === 'CMR') return isManager(role) || isReviewer ? null : 'Only a manager or the assigned reviewer can close a CMR';
      return isRequester || isManager(role) ? null : 'Only the requester or a manager can close';
    default:
      return 'Not allowed';
  }
}

export function availableActions(request, user, role) {
  return Object.entries(ACTIONS)
    .filter(([name]) => denialReason(name, request, user, role) === null)
    .map(([name, a]) => ({ name, label: a.label, requireComment: !!a.requireComment, decision: !!a.decision }));
}
