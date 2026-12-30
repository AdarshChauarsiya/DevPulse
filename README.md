# TeamFlow – Engineering Project & Change Management Platform

A Jira-inspired MERN application for engineering teams: projects, tickets, Kanban, sprints **plus** Change Management Requests (CMR), Minor Change Requests (MCR), Infrastructure Requests, a Manager Approval dashboard, deployment tracking, real-time notifications and an immutable audit log.

**Stack:** React + Vite · Tailwind CSS v4 · Zustand · Axios · dnd-kit · Recharts · Node.js + Express 5 · MongoDB + Mongoose · JWT + bcrypt · Socket.IO · Zod

---

## Quick start

```bash
npm run install:all   # installs root, server and client dependencies
npm run dev           # API on http://localhost:5001, web app on http://localhost:5173
```

No MongoDB setup needed for local development: with `MONGO_URI=memory` (the default in `server/.env`), the server starts an embedded MongoDB, keeps its data in `server/.data/`, and **loads demo data on first run**. The first start downloads the MongoDB binary (~100 MB), so it can take a minute.

### Demo accounts (password `Password@123`)

| Role | Email |
|---|---|
| Admin | admin@teamflow.dev |
| Engineering Manager | manager@teamflow.dev |
| Developer | dev@teamflow.dev · neha@teamflow.dev |
| QA Engineer | qa@teamflow.dev |
| DevOps / Infra Engineer | devops@teamflow.dev |

The login page has one-click buttons for each role. To reset the demo data, stop the server and delete `server/.data/`, or run `npm run seed` (this **wipes** the configured database).

### Using MongoDB Atlas

Set `MONGO_URI` in `server/.env` to your Atlas connection string, then run `npm run seed` once if you want the demo data.

---

## Features

| Module | Highlights |
|---|---|
| Auth & users | Register, login/logout, JWT, bcrypt, forgot/reset password (reset link shown on screen in demo mode because no email service is configured), profile, avatar upload, change password |
| Workspaces & RBAC | Multiple workspaces, invite by email (auto-join on signup), per-workspace roles (Admin, Manager, Developer, QA, DevOps), activate/deactivate members, member search |
| Light / dark theme | Sun/moon toggle in the header and on the login screens; Settings → Appearance offers Light, Dark or System (follows the OS). Saved per device and applied before first paint (no flash). Dark mode remaps the Tailwind palette in `client/src/index.css`, so new UI picks it up automatically; use `bg-surface` (not `bg-white`) for cards and panels |
| Projects | Key (TEAM, DEV…), lead, members, dates, status, priority, color, archive/restore, progress and overview dashboard |
| Tickets | Task / Bug / Story / Epic / Subtask / CMR, unique IDs (`TEAM-101`), assignee, reporter, priority, due date, labels, story points, attachments, comments, parent/child, linked tickets, full activity history |
| Kanban board | 5 columns, drag & drop with optimistic UI, filters (assignee, priority, type, search, sprint), real-time sync across users |
| Sprints | Create/edit, add/remove tickets, backlog, start/complete (only one active sprint per project), carry-over, committed vs completed points, summary |
| CMR / Infra / MCR | Type-specific forms and validation, linked dev tickets, implementation, verification and deployment notes, rollback info, attachments, discussion |
| Approvals | Pending / approved / rejected / changes-requested tabs, approve, reject or request changes, assign reviewer, permanent decision history |
| Deployments | Manual records linked to CMRs, environment, version, status, rollback status and a history of every change |
| Notifications | In-app and live (Socket.IO), toasts, mark read / mark all as read, due-soon and overdue reminders (checked every 30 min) |
| Audit logs | Append-only (the model blocks updates and deletes), filter by module, user, date, or manager decisions only |
| Dashboards & analytics | Manager and developer dashboards, throughput trend, workload, velocity, request stats, approval turnaround, deployments |
| Search | Global ⌘K search, filters, sorting and pagination on every list |

### Approval workflow rules (enforced on the server)

```
PENDING_APPROVAL ──approve──▶ APPROVED ──start──▶ IN_PROGRESS ──mark implemented──▶ VERIFICATION ──verify──▶ VERIFIED ──close──▶ CLOSED
      │  └─reject (reason mandatory)──▶ REJECTED                                         └─fail verification──▶ IN_PROGRESS
      └─request changes──▶ CHANGES_REQUESTED ──resubmit──▶ PENDING_APPROVAL
```

- Only **Admin / Engineering Manager** can approve, reject or request changes, and **never on their own request**.
- A rejection or change request **requires a comment**. Every decision stores actor, role, comment and timestamp in the request's timeline, which is never deleted.
- CMR: QA (or a manager) verifies, and a manager or the assigned reviewer closes it.
- Infra: only DevOps/Admin (or the assigned engineer) implements, and the requester verifies.
- MCR: lighter checks. The requester, owner or QA can verify.
- Production deployments must link to an approved CMR (a workspace setting).

---

## Project structure

```
server/src
  index.js            HTTP server + Socket.IO + scheduler bootstrap
  app.js              Express app and route mounting
  config.js, db.js    Env config, Mongo connection (Atlas or embedded)
  socket.js           Socket.IO auth, user and workspace rooms
  models/             User, Workspace, Invitation, Project, Issue, Sprint, Comment,
                      Request (CMR/INFRA/MCR), Deployment, Notification, ActivityLog, Counter
  middleware/         auth (JWT, workspace + role guard), validate (Zod), upload (multer), error
  routes/             auth, users, workspaces, projects, issues, sprints, comments, requests,
                      approvals, deployments, notifications, activity, dashboard, search
  services/           workflow.js (approval state machine), scheduler.js (due-date reminders)
  seed/               Demo data
client/src
  lib/                api (axios), socket, hooks (useFetch, useSocketEvent…), constants, utils
  store/              Zustand auth and notification stores
  components/         UI kit, layout (sidebar, search, notifications), shared feature components
  pages/              One file per screen
```

## REST API (all under `/api`)

The active workspace is sent in the `x-workspace-id` header. Responses for lists are `{ items, total, page, limit, pages }`.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register` `POST /auth/login` `GET /auth/me` `POST /auth/logout` `POST /auth/forgot-password` `POST /auth/reset-password` |
| Users | `PATCH /users/me` `POST/DELETE /users/me/avatar` `POST /users/me/password` |
| Workspaces | `GET/POST /workspaces` `GET/PATCH /workspaces/current` `GET /workspaces/current/members` `PATCH/DELETE /workspaces/current/members/:userId` `GET/POST /workspaces/current/invitations` `DELETE /workspaces/current/invitations/:id` |
| Projects | `GET/POST /projects` `GET/PATCH /projects/:id` |
| Issues | `GET/POST /issues` `GET/PATCH/DELETE /issues/:idOrKey` `GET /issues/:id/activity` `POST /issues/:id/links` `DELETE /issues/:id/links/:targetId` `POST /issues/:id/attachments` `DELETE /issues/:id/attachments/:attId` |
| Sprints | `GET/POST /sprints` `PATCH/DELETE /sprints/:id` `POST /sprints/:id/start` `POST /sprints/:id/complete` `POST /sprints/:id/issues` `DELETE /sprints/:id/issues/:issueId` |
| Comments | `GET /comments?entityType&entityId` `POST /comments` `PATCH/DELETE /comments/:id` |
| Requests | `GET/POST /requests` `GET/PATCH /requests/:id` `POST /requests/:id/transition` `POST /requests/:id/assign` `POST /requests/:id/attachments` `DELETE /requests/:id/attachments/:attId` |
| Approvals | `GET /approvals?tab=pending\|approved\|rejected\|changes` `GET /approvals/summary` `GET /approvals/history` |
| Deployments | `GET/POST /deployments` `GET/PATCH /deployments/:id` |
| Notifications | `GET /notifications` `GET /notifications/unread-count` `PATCH /notifications/:id/read` `POST /notifications/read-all` `DELETE /notifications/:id` |
| Other | `GET /activity` `GET /dashboard/manager` `GET /dashboard/developer` `GET /dashboard/analytics` `GET /search?q=` `GET /health` |

Socket events (server → client): `notification:new`, `issue:changed`, `comment:changed`, `request:changed`, `sprint:changed`, `project:changed`, `deployment:changed`, `activity:new`. Clients refetch on reconnect so missed events are recovered. MongoDB remains the source of truth.

---

## Performance notes

- **API:** gzip compression; list endpoints skip heavy fields (descriptions, attachments, links); dashboard and project stats are computed in single `$facet` aggregations; indexes cover the board, dashboard and activity queries; auth endpoints are rate-limited.
- **Client:** every route, the auth screens and the signed-in shell are code-split; vendor libraries sit in stable chunks (`react`, `vendor`, `charts`, `dnd`, `socket`, `zod`), so charts only load on chart pages; page chunks are preloaded while the browser is idle.
- **Data fetching:** `useFetch` caches responses (stale-while-revalidate), so revisited pages render instantly and refresh in the background. Identical concurrent requests are shared, and bursts of socket-triggered refreshes are coalesced into one request.
- **Kanban:** cards and columns are memoised, so dragging re-renders only what changed.
- **Single-host mode:** hashed assets are served with `Cache-Control: immutable, max-age=1y`, and `index.html` with `no-cache`.

## Deployment (Vercel + Render, free tiers)

**Backend → Render (Web Service)**
- Root directory: `server` · Build: `npm install` · Start: `npm start`
- Env: `NODE_ENV=production`, `MONGO_URI=<Atlas URI>`, `JWT_SECRET=<long random string>`, `CLIENT_URL=https://<your-app>.vercel.app`, `PUBLIC_API_URL=https://<your-api>.onrender.com`, `SHOW_RESET_LINK=false` once you add an email service.
- Run `npm run seed` once from the Render shell if you want demo data.

**Frontend → Vercel**
- Root directory: `client` · Framework: Vite · Env: `VITE_API_URL=https://<your-api>.onrender.com`
- `client/vercel.json` already rewrites all routes to `index.html`.

**Single host alternative:** run `npm run build`, then `npm start`. The API serves `client/dist` itself.

> Notes: Render's free disk is ephemeral, so uploaded attachments and avatars are lost on redeploy. Move them to S3 or Cloudinary for persistence. Free instances also sleep when idle, so treat this as a demo/portfolio environment, not a high-availability production setup.
