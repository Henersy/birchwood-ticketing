---
title: Security checklist
date: 2026-12-11
tags: [deployment, security, checklist]
---

# Security checklist

Ticked items are done in the code and verified by automated tests ([Test results](../status/test-results.md)). Unticked items need the company's infrastructure or decisions.

## Application (done)

- [x] Every endpoint requires sign-in except `/health`; role policies on IT and admin endpoints
- [x] Development sign-in impossible in Production (startup fails); Entra mode fails without tenant config
- [x] No "first user becomes admin"; first admins come from configuration
- [x] Requesters can't see or act on other people's tickets (404 plus an audit entry)
- [x] Internal notes, activity and attachments never sent to requesters
- [x] Validation and text cleaning on every input; parameterized SQL only
- [x] Attachment type allowlist with content checks, size and count limits, random names outside the web root, download-only, access-checked and audited
- [x] Rate limiting per user
- [x] Security headers; no stack traces outside Development
- [x] Append-only audit trail of changes and security events
- [x] Entra tokens from other tenants and guest accounts refused; directory-only role mode available (`Authorization:RoleSource=Directory`)
- [x] Internal notes and IT-only files hidden in the web app and the API (tested in browser sessions)
- [x] Web app keeps sign-in tokens in session storage only; no tokens, tickets or permissions in local storage
- [x] Content Security Policy blocks scripts and connections to other sites
- [x] Least-privilege SQL role `helpdesk_app`: the app can't change or delete audit entries (tested as that login)
- [x] Optional fail-closed upload scanner (`Attachments:Scanner`)
- [x] No secrets in the repository; vulnerable dependency check passes (`dotnet list package --vulnerable`)

## Infrastructure (needs approval)

- [ ] HTTPS with a trusted certificate; TLS 1.2+ only; HSTS verified
- [ ] App pool runs as a gMSA/service account with least privilege; SQL login only in the `helpdesk_app` role
- [ ] SQL Server connection encrypted (`Encrypt=true` with a trusted certificate)
- [ ] Attachments folder outside the site, Modify rights for the app pool only
- [ ] Site reachable only from the internal network or VPN
- [ ] Entra app registrations reviewed; group/app-role assignment set up; bootstrap admin set, then removed from config once roles are managed in Entra
- [ ] Antivirus scanning of uploads: configure `Attachments:Scanner` with the company's scanner and set `Required=true` (the Defender example is untested)
- [ ] SQL Server Audit or ledger tables to record what database administrators change (the app role can't, but a DBA can)
- [ ] Logs collected centrally (Windows Event Log / SIEM) and the audit log retention period agreed
- [ ] Backups encrypted and restore tested
- [ ] Penetration test or security review before company-wide rollout
- [ ] Production work moved to a **private** repository; GitHub Pages preview kept empty (no company data) or turned off

Related: [Security model](../architecture/security-model.md), [Production readiness checklist](production-readiness-checklist.md)
