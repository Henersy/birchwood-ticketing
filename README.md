# Birchwood Foods Service Desk

A lightweight ticketing system for submitting and tracking requests across Birchwood Foods plants and departments.

## Features

- Create tickets with title, description, category, priority, location, assignee and requester contact
- Dashboard counts (open, in progress, waiting, resolved, urgent & unresolved); click a card to filter
- Search, filter by status/priority/category/location, and sort
- Ticket detail panel: change status, priority, assignee, category and location, with every change logged
- Comments / activity history per ticket
- Export to CSV (for Excel), plus JSON backup and restore

## Running it

No install or server needed. Open `index.html` in a browser.

To host it for your team, any static web host works (GitHub Pages, an internal web server, SharePoint, etc.).

## Customizing

Edit the `CONFIG` block at the top of `app.js` to match your sites and teams:

```js
categories: [...],   // ticket categories
locations:  [...],   // plants / buildings
assignees:  [...],   // teams or people tickets can be assigned to
idPrefix:   "BW-",   // ticket number prefix
```

## Data storage (important)

Tickets are saved in the **browser's local storage**. Each computer/browser keeps its own list of tickets, so this version suits one desk or one shared PC. Use **Backup** regularly, and **Restore** to move tickets to another machine.

To let the whole company share one ticket list, the next step is to add a small backend (for example a database with an API) and replace the `load()` / `save()` functions in `app.js`.
