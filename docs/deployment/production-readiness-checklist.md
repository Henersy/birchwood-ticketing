---
title: Production readiness checklist
date: 2026-12-11
tags: [deployment, checklist]
---

# Production readiness checklist

## Approvals

- [ ] IT management approves the project and the pilot plan
- [ ] Server, SQL Server and certificate resources approved
- [ ] Microsoft 365 admin approves the Entra app registrations (and later the Graph permissions)
- [ ] Data retention for tickets, attachments and the audit log agreed

## Product

- [x] Phase 1: backend, database, authorization, audit, attachments, SLA engine, backups
- [x] Phase 2: both portals running on the API, responsive layouts tested in desktop, tablet and phone browser sizes (automated)
- [ ] Phase 2 checked by hand on a real plant-floor PC, tablet and phone
- [x] Phase 3: incidents, service catalog and approvals, real-time updates, SLA calendars, merging, export (automated tests in Chromium, Firefox, WebKit and Edge)
- [ ] Demonstration defaults replaced: SLA targets, business hours and holidays, escalation rules, request types and approvers, managers
- [ ] IIS WebSocket Protocol installed, and real-time updates confirmed through the company proxy
- [ ] Real locations, departments and SLA targets entered by an Admin
- [ ] Notifications (Phase 4) approved, or a manual process agreed in the meantime
- [ ] Short user guide for employees and IT

## Operations

- [ ] IIS site, HTTPS and DNS working (see [IIS deployment](iis-deployment.md), [HTTPS and internal DNS](https-and-internal-dns.md))
- [ ] Nightly backups running and one test restore done (see [Backup and restore](backup-and-restore.md))
- [ ] `/health` monitored
- [ ] Release and rollback rehearsed once (see [Deployment and rollback](deployment-and-rollback.md))
- [ ] Support path when the help desk itself is down (phone or Teams)

## Pilot

- [ ] One location and one department for 2–4 weeks
- [ ] Feedback collected and fixed
- [ ] Company-wide rollout announced

Related: [Security checklist](security-checklist.md), [Roadmap](../project/roadmap.md)
