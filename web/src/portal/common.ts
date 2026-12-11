import { Barcode, Cpu, Factory, KeyRound, Laptop, Mail, Printer, Wifi, type LucideIcon } from "lucide-react";

/** Shortcuts on the employee home page. Each pre-selects a category (matched by name) and suggests a subject. */
export interface CommonIssue { key: string; label: string; category: string; subject: string; icon: LucideIcon; hint: string }

export const COMMON_ISSUES: CommonIssue[] = [
  { key: "label-printer", label: "Label printer not printing", category: "Printer / Label Printer", subject: "Label printer not printing", icon: Printer,
    hint: "Include the printer name on the sticker (for example ZT411-P1-LINE3) and what the display shows." },
  { key: "scanner", label: "Barcode scanner problem", category: "Barcode Scanner", subject: "Barcode scanner not scanning", icon: Barcode,
    hint: "Tell us the scanner's asset tag and whether it beeps, shows a light, or does nothing." },
  { key: "password", label: "Password or locked account", category: "Active Directory / Account Access", subject: "Locked out of my account", icon: KeyRound,
    hint: "Never include your password. Tell us which system locked you out." },
  { key: "m365", label: "Outlook, Teams or Office", category: "Microsoft 365", subject: "Problem with Outlook", icon: Mail,
    hint: "Tell us which app and copy any error message exactly." },
  { key: "network", label: "Wi-Fi or network down", category: "Network / Wi-Fi", subject: "Can't connect to the network", icon: Wifi,
    hint: "Tell us where you are (building, area or line) and whether others nearby are affected." },
  { key: "computer", label: "Computer won't start or is slow", category: "Computer / Laptop", subject: "Computer problem", icon: Laptop,
    hint: "The computer name is on a sticker, usually starting with BW-." },
  { key: "production", label: "Production system issue", category: "Production Systems", subject: "Production system issue", icon: Factory,
    hint: "If a line or shipping is stopped, choose \"Production or shipping is stopped\" below so IT is alerted immediately." },
  { key: "software", label: "Request software or equipment", category: "Software Requests", subject: "Software request", icon: Cpu,
    hint: "Tell us what you need and why. Your manager may be asked to approve." },
];

export function issueByKey(key: string | null) {
  return COMMON_ISSUES.find((i) => i.key === key) ?? null;
}
