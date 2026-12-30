import { Badge } from './ui';
import { ISSUE_TYPES, STATUSES, PRIORITIES, REQUEST_STATUSES, REQUEST_TYPES, ENVIRONMENTS, DEPLOYMENT_STATUSES, ROLES } from '../lib/constants';
import { humanize } from '../lib/utils';

export const TypeBadge = ({ type }) => <Badge className={ISSUE_TYPES[type]?.color}>{ISSUE_TYPES[type]?.label || type}</Badge>;
export const TypeDot = ({ type }) => <span title={ISSUE_TYPES[type]?.label} className={`inline-block h-2.5 w-2.5 shrink-0 rounded-sm ${ISSUE_TYPES[type]?.dot}`} />;
export const StatusBadge = ({ status }) => <Badge className={STATUSES[status]?.color}>{STATUSES[status]?.label || status}</Badge>;
export const PriorityBadge = ({ priority, compact }) => (
  <Badge className={PRIORITIES[priority]?.color}>
    <span className="font-bold">{PRIORITIES[priority]?.icon}</span>
    {!compact && PRIORITIES[priority]?.label}
  </Badge>
);
export const RequestStatusBadge = ({ status }) => <Badge className={REQUEST_STATUSES[status]?.color}>{REQUEST_STATUSES[status]?.label || status}</Badge>;
export const RequestTypeBadge = ({ type }) => <Badge className={REQUEST_TYPES[type]?.color}>{REQUEST_TYPES[type]?.label || type}</Badge>;
export const EnvBadge = ({ env }) => <Badge className={ENVIRONMENTS[env]?.color}>{ENVIRONMENTS[env]?.label || env}</Badge>;
export const DeployStatusBadge = ({ status }) => <Badge className={DEPLOYMENT_STATUSES[status]?.color}>{DEPLOYMENT_STATUSES[status]?.label || humanize(status)}</Badge>;
export const RoleBadge = ({ role }) => {
  const colors = { ADMIN: 'bg-red-50 text-red-700', MANAGER: 'bg-indigo-50 text-indigo-700', DEVELOPER: 'bg-emerald-50 text-emerald-700', QA: 'bg-amber-50 text-amber-800', DEVOPS: 'bg-cyan-50 text-cyan-700' };
  return <Badge className={colors[role]}>{ROLES[role] || role}</Badge>;
};
