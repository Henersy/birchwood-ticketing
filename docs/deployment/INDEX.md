---
title: Deployment
date: 2026-12-11
tags: [index, deployment]
---

# Deployment

All production steps need company approval first. Everything here uses placeholders; real names and secrets go only on the servers.

- [Development setup](development-setup.md): run the API and tests on a developer PC.
- [Connect the database](connect-database.md): create the SQL Server database from the scripts, permissions, connection string, upgrades.
- [IIS deployment](iis-deployment.md): install on Windows Server with IIS and SQL Server.
- [HTTPS and internal DNS](https-and-internal-dns.md): certificate, binding, DNS name.
- [Entra ID app registration](entra-id-app-registration.md): single sign-on, roles from groups, Microsoft Graph permissions for later phases.
- [Backup and restore](backup-and-restore.md): database and attachment backups, tested restore procedure.
- [Deployment and rollback](deployment-and-rollback.md): releasing a new version and undoing it.
- [Security checklist](security-checklist.md): review before go-live.
- [Production readiness checklist](production-readiness-checklist.md): everything that must be true before employees use it.

Up: [Documentation home](../README.md)
