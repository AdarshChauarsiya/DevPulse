import Issue from '../models/Issue.js';
import { notify } from '../utils/notify.js';

/** Periodically notifies assignees about due-soon and overdue tickets. */
export async function checkDueDates() {
  const now = new Date();
  const soon = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const dueSoon = await Issue.find({
    status: { $ne: 'DONE' },
    dueDate: { $gte: now, $lte: soon },
    dueSoonNotified: false,
    assignee: { $ne: null },
  }).limit(500);
  for (const issue of dueSoon) {
    await notify({
      users: [issue.assignee],
      workspace: issue.workspace,
      type: 'DUE_SOON',
      title: `${issue.key} is due within 24 hours`,
      message: issue.title,
      link: `/issues/${issue.key}`,
    });
    issue.dueSoonNotified = true;
    await issue.save();
  }

  const overdue = await Issue.find({ status: { $ne: 'DONE' }, dueDate: { $lt: now }, overdueNotified: false }).limit(500);
  for (const issue of overdue) {
    await notify({
      users: [issue.assignee, issue.reporter],
      workspace: issue.workspace,
      type: 'OVERDUE',
      title: `${issue.key} is overdue`,
      message: issue.title,
      link: `/issues/${issue.key}`,
    });
    issue.overdueNotified = true;
    await issue.save();
  }
}

export function startScheduler() {
  const run = () => checkDueDates().catch((e) => console.error('[scheduler]', e.message));
  setTimeout(run, 10_000);
  return setInterval(run, 30 * 60 * 1000);
}
