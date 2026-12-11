import { Placeholder } from "../components/Placeholder";

export const AssetsPlaceholder = () => (
  <Placeholder title="Assets" phase={5} description="The asset register is in the database and tickets already link to assets by tag or computer name. The screens to browse and manage assets come in Phase 5."
    planned={["Computer name, asset tag, serial, model, OS, warranty, deployment date and refresh eligibility", "Assigned employee, location and department",
      "Tickets per device", "Optional read-only sync from Active Directory, Entra ID and Intune (needs company approval)"]} />
);
export const KnowledgePlaceholder = ({ staff }: { staff?: boolean }) => (
  <Placeholder title="Knowledge base" phase={7} description={staff ? "Internal troubleshooting procedures and employee self-help articles come in Phase 7."
    : "Step-by-step help for common problems is coming. Until then, submit a ticket and IT will help."}
    planned={staff ? ["Searchable articles with categories", "Draft and published states, revision history", "Employee-facing and IT-only articles", "Link articles to tickets"]
      : ["How-to guides for printers, scanners, passwords and Microsoft 365", "Search before you submit a ticket"]} />
);
export const ReportsPlaceholder = () => (
  <Placeholder title="Reports" phase={6} description="The Overview already shows live counts and technician workload. Full reporting comes in Phase 6."
    planned={["Tickets over time, first-response and resolution times", "By location, category and technician", "SLA compliance and recurring issues",
      "Production-related incidents and backlog", "CSV export for administrators"]} />
);
