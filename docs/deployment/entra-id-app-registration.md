---
title: Entra ID app registration
date: 2026-12-11
tags: [deployment, entra-id, microsoft-365]
---

# Entra ID app registration

> [!IMPORTANT]
> Needs approval from whoever administers the company's Microsoft 365 tenant. Nothing here has been done in a real tenant. Object ids and tenant ids are configuration, not secrets, but keep them out of this public repository.

## 1. Register the API

Entra admin center → App registrations → New registration:

- Name: `Birchwood Help Desk API`. Supported accounts: **this organizational directory only**. No redirect URI.
- **Expose an API**: set the Application ID URI (default `api://<client-id>`) and add the scope `access_as_user` ("Access the help desk as the signed-in user", admins and users can consent).
- **App roles** (allowed member types: Users/Groups):

| Display name | Value |
|---|---|
| Help Desk IT Staff | `HelpDesk.ITStaff` |
| Help Desk Administrator | `HelpDesk.Administrator` |

- Note the **Directory (tenant) ID** and **Application (client) ID**. They become `AzureAd__TenantId` and `AzureAd__ClientId`; set `AzureAd__Audience` to the Application ID URI.

The API only validates tokens, so it needs **no client secret** in Phases 1–3.

## 2. Register the web app (sign-in page)

New registration `Birchwood Help Desk Web`, this directory only:

- **Authentication → Add a platform → Single-page application**, redirect URI `https://helpdesk.example.internal/` (placeholder; add `http://localhost:5173/` only in a separate test registration, never in production).
- No client secret, no implicit grant (the app uses authorization code with PKCE through MSAL.js).
- **API permissions → Add → My APIs → Birchwood Help Desk API → `access_as_user`**, then grant admin consent.
- Set `Spa__ClientId` to this registration's client id and `Spa__ApiScope` to `api://<api-client-id>/access_as_user` on the server.

The browser keeps tokens in session storage (cleared when the tab closes), never in local storage or cookies the app writes.

## 3. Give people roles

Choose one; both can be used together (the highest role wins):

- **App roles (recommended):** Enterprise applications → *Birchwood Help Desk API* → Users and groups → assign the IT security group to *Help Desk IT Staff* and the IT managers to *Help Desk Administrator*. Assigning **groups** requires Entra ID P1, which Microsoft 365 E3/E5 and Business Premium include.
- **Security group claims:** Token configuration → Add groups claim → Security groups. Put the group object ids in `Authorization__GroupRoles__ITStaff__0` and so on. If a user is in more than about 200 groups, Entra leaves groups out of the token; app roles avoid this.

Everyone else in the tenant can sign in as a **Requester**. To limit sign-in to employees in specific groups, set *Assignment required = Yes* on the enterprise application and assign an all-staff group.

The first Administrator: put their user object id in `Authorization__BootstrapAdminObjectIds__0` (or give them the app role).

## 4. Microsoft Graph permissions for later phases

Request these only when each phase is approved. All are application permissions needing admin consent, unless noted otherwise.

| Phase | Purpose | Permission | Limit it with |
|---|---|---|---|
| 4 | Send notification email from the IT mailbox | `Mail.Send` (application) | Exchange **RBAC for Applications** (or an Application Access Policy) scoped to the IT mailbox only |
| 4 | Read the shared IT mailbox to turn emails into tickets | `Mail.ReadWrite` (application; needed to mark messages processed) | RBAC for Applications scoped to that mailbox |
| 4 | Post P1 alerts to a Teams channel | No Graph permission: a Teams **Workflows** "post to channel when a webhook request is received" URL, stored as a secret | Only the IT channel owners can create it |
| 5 | Read users and groups (asset owners, department) | `User.Read.All`, `GroupMember.Read.All` (read-only) | |
| 5 | Read Intune device inventory | `DeviceManagementManagedDevices.Read.All` (read-only) | |

Graph application permissions can't post ordinary messages to a Teams channel, which is why the Workflows webhook is recommended for alerts. Phase 4 will need a **certificate** credential, stored in the server's certificate store rather than a client secret in configuration. No write permission to devices or directory accounts will ever be requested.

Related: [Security model](../architecture/security-model.md), [IIS deployment](iis-deployment.md)
