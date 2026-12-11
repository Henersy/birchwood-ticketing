---
title: HTTPS and internal DNS
date: 2026-12-11
tags: [deployment, https, dns]
---

# HTTPS and internal DNS

> [!IMPORTANT]
> Needs company approval and the IT team's real names. Every name below is a placeholder.

## DNS

Create an internal DNS record on the domain's DNS servers (DNS Manager → Forward Lookup Zones → the internal zone):

- An **A record** `helpdesk` pointing at the IIS server's IP address, or a **CNAME** `helpdesk` pointing at the server's host name.
- Result: `helpdesk.example.internal`. If the company uses a public domain internally (split-brain DNS), a name like `helpdesk.<company-domain>` also works, and a public certificate becomes possible.
- Keep it internal-only unless remote access through VPN or an application proxy is approved.

## Certificate

Choose one:

1. **Internal certificate authority** (Active Directory Certificate Services): request a Web Server certificate for `helpdesk.example.internal`. Domain-joined PCs, and phones enrolled in Intune with the root certificate, trust it automatically.
2. **Public certificate**, if the name is under a public domain the company owns. Trusted by every device, including personal phones.

Import it into *Local Computer → Personal*, including the private key.

## IIS binding

1. Site → Bindings → Add: type `https`, port 443, host name `helpdesk.example.internal`, select the certificate, tick *Require Server Name Indication*.
2. Keep an `http` port 80 binding only so the app can redirect to HTTPS, or remove it.
3. TLS: Windows Server 2022/2025 use TLS 1.2/1.3 by default. Confirm TLS 1.0/1.1 are disabled (IIS Crypto or the registry, per company policy).

The app adds HSTS and redirects HTTP to HTTPS in Production. HSTS makes browsers refuse plain HTTP for a year, so get HTTPS working before the first production start.

## Entra ID redirect URI

The front end's redirect URI in Entra ID must match exactly: `https://helpdesk.example.internal/` (Phase 2). See [Entra ID app registration](entra-id-app-registration.md).

Related: [IIS deployment](iis-deployment.md), [Security checklist](security-checklist.md)
