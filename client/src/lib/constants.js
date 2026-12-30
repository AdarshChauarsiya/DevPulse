export const ROLES = {
  ADMIN: 'Admin',
  MANAGER: 'Engineering Manager',
  DEVELOPER: 'Developer',
  QA: 'QA Engineer',
  DEVOPS: 'DevOps / Infra Engineer',
};
export const MANAGER_ROLES = ['ADMIN', 'MANAGER'];

export const ISSUE_TYPES = {
  TASK: { label: 'Task', color: 'bg-sky-100 text-sky-700', dot: 'bg-sky-500' },
  BUG: { label: 'Bug', color: 'bg-red-100 text-red-700', dot: 'bg-red-500' },
  STORY: { label: 'Story', color: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500' },
  EPIC: { label: 'Epic', color: 'bg-purple-100 text-purple-700', dot: 'bg-purple-500' },
  SUBTASK: { label: 'Subtask', color: 'bg-slate-100 text-slate-700', dot: 'bg-slate-400' },
  CMR: { label: 'CMR', color: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' },
};

export const STATUSES = {
  TODO: { label: 'To Do', color: 'bg-slate-100 text-slate-700', accent: 'bg-slate-400' },
  IN_PROGRESS: { label: 'In Progress', color: 'bg-blue-100 text-blue-700', accent: 'bg-blue-500' },
  CODE_REVIEW: { label: 'Code Review', color: 'bg-violet-100 text-violet-700', accent: 'bg-violet-500' },
  TESTING: { label: 'Testing', color: 'bg-amber-100 text-amber-800', accent: 'bg-amber-500' },
  DONE: { label: 'Done', color: 'bg-emerald-100 text-emerald-700', accent: 'bg-emerald-500' },
};
export const STATUS_ORDER = ['TODO', 'IN_PROGRESS', 'CODE_REVIEW', 'TESTING', 'DONE'];

export const PRIORITIES = {
  LOW: { label: 'Low', color: 'bg-slate-100 text-slate-600', icon: '↓' },
  MEDIUM: { label: 'Medium', color: 'bg-yellow-100 text-yellow-800', icon: '=' },
  HIGH: { label: 'High', color: 'bg-orange-100 text-orange-700', icon: '↑' },
  CRITICAL: { label: 'Critical', color: 'bg-red-100 text-red-700', icon: '⇈' },
};

export const PROJECT_STATUSES = {
  PLANNING: { label: 'Planning', color: 'bg-slate-100 text-slate-700' },
  ACTIVE: { label: 'Active', color: 'bg-emerald-100 text-emerald-700' },
  ON_HOLD: { label: 'On Hold', color: 'bg-amber-100 text-amber-800' },
  COMPLETED: { label: 'Completed', color: 'bg-blue-100 text-blue-700' },
};

export const REQUEST_TYPES = {
  CMR: { label: 'CMR', name: 'Change Management Request', path: '/requests/cmr', color: 'bg-amber-100 text-amber-800' },
  INFRA: { label: 'Infra', name: 'Infrastructure Request', path: '/requests/infra', color: 'bg-cyan-100 text-cyan-800' },
  MCR: { label: 'MCR', name: 'Minor Change Request', path: '/requests/mcr', color: 'bg-pink-100 text-pink-700' },
};

export const REQUEST_STATUSES = {
  PENDING_APPROVAL: { label: 'Pending Approval', color: 'bg-amber-100 text-amber-800' },
  CHANGES_REQUESTED: { label: 'Changes Requested', color: 'bg-orange-100 text-orange-700' },
  REJECTED: { label: 'Rejected', color: 'bg-red-100 text-red-700' },
  APPROVED: { label: 'Approved', color: 'bg-emerald-100 text-emerald-700' },
  IN_PROGRESS: { label: 'In Implementation', color: 'bg-blue-100 text-blue-700' },
  VERIFICATION: { label: 'In Verification', color: 'bg-violet-100 text-violet-700' },
  VERIFIED: { label: 'Verified', color: 'bg-teal-100 text-teal-700' },
  CLOSED: { label: 'Closed', color: 'bg-slate-200 text-slate-700' },
};
export const REQUEST_FLOW = ['PENDING_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'VERIFICATION', 'VERIFIED', 'CLOSED'];

export const ENVIRONMENTS = {
  DEV: { label: 'Dev', color: 'bg-slate-100 text-slate-700' },
  QA: { label: 'QA', color: 'bg-sky-100 text-sky-700' },
  STAGING: { label: 'Staging', color: 'bg-violet-100 text-violet-700' },
  PRODUCTION: { label: 'Production', color: 'bg-red-100 text-red-700' },
};

export const RISK_LEVELS = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical' };

const titleCase = (s) => s.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const toMap = (arr, overrides = {}) => Object.fromEntries(arr.map((k) => [k, overrides[k] || titleCase(k)]));

export const CATEGORIES = {
  CMR: toMap(['FEATURE_RELEASE', 'BUG_FIX', 'CONFIGURATION', 'DATABASE', 'INFRASTRUCTURE', 'SECURITY_PATCH', 'OTHER']),
  INFRA: toMap(
    ['DATABASE_CREATION', 'REDIS_INSTANCE', 'S3_BUCKET', 'SERVER_PROVISIONING', 'CPU_RAM_INCREASE', 'FIREWALL_CONFIGURATION', 'API_GATEWAY', 'ENVIRONMENT_ACCESS', 'NETWORK_CONFIGURATION', 'STORAGE'],
    { S3_BUCKET: 'S3 Bucket', CPU_RAM_INCREASE: 'CPU / RAM Increase', API_GATEWAY: 'API Gateway Changes', STORAGE: 'Storage Request' }
  ),
  MCR: toMap(['API_TIMEOUT', 'CRON_SCHEDULE', 'ENV_VARIABLE', 'FEATURE_FLAG', 'CONFIGURATION', 'DB_CONFIGURATION', 'OTHER'], {
    API_TIMEOUT: 'API Timeout Update',
    ENV_VARIABLE: 'Environment Variable',
    DB_CONFIGURATION: 'Minor DB Configuration',
  }),
};

export const DEPLOYMENT_STATUSES = {
  PLANNED: { label: 'Planned', color: 'bg-slate-100 text-slate-700' },
  IN_PROGRESS: { label: 'In Progress', color: 'bg-blue-100 text-blue-700' },
  SUCCESS: { label: 'Success', color: 'bg-emerald-100 text-emerald-700' },
  FAILED: { label: 'Failed', color: 'bg-red-100 text-red-700' },
  ROLLED_BACK: { label: 'Rolled Back', color: 'bg-orange-100 text-orange-700' },
};
export const ROLLBACK_STATUSES = { NOT_REQUIRED: 'Not required', PENDING: 'Rollback pending', ROLLED_BACK: 'Rolled back' };

export const CHART_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#64748b'];
