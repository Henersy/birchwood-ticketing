---
title: Front end (web app)
date: 2026-12-11
tags: [architecture, frontend, phase-2]
---

# Front end (web app)

One React + TypeScript app in `web/` serves both the **employee portal** (`/`) and the **IT Desk** (`/desk`). It is built three ways from the same code.

| Build | Command | Output | Talks to |
|---|---|---|---|
| Development | `npm run dev` | Vite dev server on :5173, `/api` proxied to :5114 | Local API, development sign-in |
| Public preview | `npm run build:demo` | `web/dist-demo` (GitHub Pages) | Nothing: empty, in the browser |
| Production | `npm run build` | `server/src/Birchwood.HelpDesk.Api/wwwroot` | The same IIS site's API, Microsoft Entra ID sign-in |

## Why React, TypeScript and Vite

Version 2 was plain HTML and JavaScript with all state in `localStorage`. Version 3 has about 25 screens, three roles, concurrency handling and an auth layer, so it needed components and type checking. The full reasoning is in [decisions](decisions.md) (ADR 18). Runtime dependencies are kept to five: `react`, `react-dom`, `react-router`, `lucide-react` (icons) and `@azure/msal-browser` (Microsoft sign-in). There is no UI kit, CSS framework or state library; the design system is about 450 lines of plain CSS.

## Structure

```
web/src/
  api/        types.ts (mirrors the C# DTOs) · api.ts (HelpDeskApi interface, ApiError) · http.ts (real API)
  auth/       session.tsx (who is signed in, which back end) · entra.ts (MSAL) · SignIn.tsx
  components/ ui.tsx (buttons, fields, badges, tables, SLA timer, skeletons…) · feedback.tsx (toasts, dialogs, confirm) · shell.tsx · guards.tsx
  tickets/    parts.tsx: conversation, timeline, attachments, composer (shared by portal and desk)
  portal/     Home, Submit, My tickets, Ticket view, Profile
  desk/       Overview, TicketQueue (all/mine/unassigned/critical), TicketWorkspace, admin/Administration, Settings, placeholders
  styles/     tokens.css (colors, light and dark) · base.css · components.css
```

Screens only call the `HelpDeskApi` interface, implemented by `http.ts`.

## Sign-in and tokens

- **Production (Entra ID).** MSAL redirect sign-in. Tokens are kept in `sessionStorage` (cleared when the tab closes) and sent as `Authorization: Bearer`. There are no cookies, so cross-site request forgery doesn't apply. The settings come from `GET /api/client-config`, so no tenant or client id is built into the bundle.
- **Development.** A picker of the fictional seeded accounts. The chosen email is kept in `sessionStorage` and sent as `X-Dev-User`. The server only accepts that header in Development/Testing (see [security model](security-model.md)).
- `localStorage` holds one thing: the theme preference (`bw.pref.theme`). Tickets, people and permissions always come from the server.

## Permissions in the browser

`RequireRole` hides the IT Desk from employees and Administration from technicians. This is for tidiness only: every API call is checked on the server, and the end-to-end tests call the API directly to prove it.

## Keeping data fresh, and concurrent edits

- `useAsync(load, deps, pollMs)` refreshes while the tab is visible (every 30 s for queues and the dashboard, 20 s for an open ticket) and again when the tab becomes visible. Errors during a background refresh keep the last good data.
- **Real-time (Phase 3).** `lib/realtime.tsx` (`RealtimeProvider`) loads `@microsoft/signalr` on demand and connects to `/hubs/helpdesk` with the same credential as the API (Entra token, or the development user). `useLive(events, reload)` reloads a screen within about half a second of a matching event and returns the polling interval to use: 2 minutes while connected, the normal 20–60 s when not. `useWatchTicket(n)` subscribes to one ticket. The top bar shows the connection state (Live / Updating every few seconds).
- **The ticket workspace never overwrites silently.** Edits are a local draft based on the ticket's `rowVersion`.
  - If a background refresh brings a newer version while there are no edits, the screen updates.
  - If there are edits, a warning banner appears instead and the edits are kept.
  - Saving on an old version gets a 409 from the server, and the banner offers **Load latest, keep my edits**. This re-applies only the fields this technician changed on top of the other person's version, for review and saving.
  - Assigning, replying and uploading don't conflict, because the server applies them to the latest version.

## UI components (design system)

| Component | Purpose |
|---|---|
| `Button` | `primary` (Birchwood red), `default`, `ghost`, `danger`, `internal` (amber, for IT-only actions); sizes sm/md/lg; busy spinner |
| `Field` + `Input/Select/TextArea` | Label, hint and error wired with `aria-describedby`; invalid state |
| `StatusBadge`, `PriorityBadge` | Consistent colors. P1 is solid red with an icon; others are tinted |
| `SlaTimer` | Countdown with ok/warn/breached colors and an optional bar |
| `Panel`, `PageHeader`, `Banner` | Layout and messages (info, warn, error, critical) |
| `Skeleton`, `SkeletonRows`, `EmptyState`, `ErrorState` | Loading, empty and failure states on every list |
| `Dialog`, `useConfirm`, `useToast` | Native `<dialog>` (focus trap and Escape for free), confirmations, toasts |
| `Composer` | Two tabs, **Public reply** and **Internal note**. Internal mode turns the whole box amber with a lock icon and the text "Only IT staff can see internal notes. Dana will not see this"; the button reads "Add internal note" |
| `Conversation` | Internal notes are amber with a dashed border and an "Internal note · IT only" badge |

**Design rules.**
- Look: white and light-gray surfaces, Birchwood red (#c4161c) only for primary actions, P1 and the current location. 4–8 px corner radius, Segoe UI/system font, 13–14 px body text.
- Motion and theme: no decorative animation; transitions are limited to the mobile menu. Dark mode follows the system or a manual choice.
- Breakpoints:
  - Below 1600 px the queue folds location and created date into the subject line.
  - Below 1180 px the side panel narrows.
  - Below 960 px the sidebar becomes a menu and ticket details stack under the conversation.
  - Below 640 px queues become cards.

## Public preview (16 Dec 2026)

The GitHub Pages site is an **empty preview**: the same screens, backed by an in-browser `DemoApi` (`api/demo.ts`) that starts with no people, tickets, incidents, assets or templates. It holds only the app's built-in settings (the three sites, categories, SLA defaults, request types, one default schedule) and three placeholder views: Preview Administrator, Preview Technician and Preview Employee (`@preview.invalid`). Whatever a visitor enters stays in that tab's `sessionStorage`. It never calls a server (tested).

| | GitHub Pages preview | Internal application |
|---|---|---|
| Data | Empty; visitor's entries in that tab only | SQL Server |
| Server calls | None (tested: no `/api` calls, nothing leaves the page) | Same-origin API |
| Sign-in | "View as" picker, labelled Preview | Entra ID |

Built with `npm run build:demo` into `web/dist-demo`, copied to the root of `main`. The production build doesn't contain the preview code (checked by searching the built files).

## Phase 3 screens and components

- **IT Desk:** Incidents (list, declare, detail with timeline, linked tickets, root cause and review), Approvals, Favourites, Watching, "New ticket" (log for an employee, with templates), availability picker, notification bell, keyboard shortcuts (`?` lists them).
- **Ticket workspace panels** (`desk/WorkspacePanels.tsx`): related/parent/child tickets, tags, watchers, SLA with pause state and history, assignment suggestions, possible duplicates, merge and escalate dialogs, incident strip, request answers and approvals. Saved replies in the composer.
- **Queue:** more filters (tag, incident, SLA state, approval, production line, updated dates), bulk status/priority/category change, CSV export, team saved views.
- **Employee portal:** "Request something" (service catalog and request forms), Approvals (for managers), duplicate hints while writing a ticket, incident strip and approval progress on their tickets. No technician features.
- **Administration:** Business hours, Escalation, Request types (approval steps), Templates, Automation, plus manager and skills on each user. Every policy screen carries a "Demonstration defaults" banner.

Related: [Architecture overview](architecture-overview.md), [Security model](security-model.md), [API overview](api-overview.md), [Decisions](decisions.md)
