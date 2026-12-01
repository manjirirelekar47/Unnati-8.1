import type { LucideIcon } from "lucide-react";
import {
  Bot,
  Calculator,
  Camera,
  CheckCircle2,
  ClipboardList,
  Inbox,
  LayoutDashboard,
  ShieldCheck,
  ShoppingBag,
  Users,
  Wallet,
} from "lucide-react";
import type { TranslationDictionary } from "@/lib/i18n";

export type NavGroupKey = keyof TranslationDictionary["navGroups"];
export type NavLabelKey = keyof TranslationDictionary["nav"];

export interface NavRouteItem {
  href: string;
  labelKey: NavLabelKey;
  group: NavGroupKey;
  owner: "Manjiri" | "Samruddhi" | "Sharvari";
  icon: LucideIcon;
  primaryMobile?: boolean;
  summary: string;
}

export const NAV_ROUTES: NavRouteItem[] = [
  {
    href: "/",
    labelKey: "dashboard",
    group: "core",
    owner: "Manjiri",
    icon: LayoutDashboard,
    primaryMobile: true,
    summary: "SHG command overview, quick actions, and live role summary",
  },
  {
    href: "/orders",
    labelKey: "orders",
    group: "core",
    owner: "Manjiri",
    icon: ShoppingBag,
    primaryMobile: true,
    summary: "Bulk buyer orders, quantities, deadlines, and fulfillment status",
  },
  {
    href: "/proposals",
    labelKey: "proposals",
    group: "core",
    owner: "Manjiri",
    icon: Inbox,
    primaryMobile: true,
    summary: "AI-drafted order proposals awaiting SHG leader acceptance",
  },
  {
    href: "/payouts",
    labelKey: "payouts",
    group: "core",
    owner: "Manjiri",
    icon: Wallet,
    primaryMobile: true,
    summary: "Member payout ledger and milestone disbursement stepper",
  },
  {
    href: "/agents",
    labelKey: "agents",
    group: "core",
    owner: "Manjiri",
    icon: Bot,
    summary: "Transparent timeline of agentic costing, allocation, and QA steps",
  },
  {
    href: "/costing",
    labelKey: "costing",
    group: "planning",
    owner: "Samruddhi",
    icon: Calculator,
    summary: "Raw material estimation, fair labor rate, and margin calculation",
  },
  {
    href: "/allocation",
    labelKey: "allocation",
    group: "planning",
    owner: "Samruddhi",
    icon: Users,
    summary: "Skill-aware task distribution across SHG members",
  },
  {
    href: "/work-log",
    labelKey: "workLog",
    group: "execution",
    owner: "Sharvari",
    icon: ClipboardList,
    summary: "Daily member output check-ins and voice-assisted batch logs",
  },
  {
    href: "/quality",
    labelKey: "quality",
    group: "execution",
    owner: "Sharvari",
    icon: ShieldCheck,
    summary: "Batch inspection checklists and quality scorecards",
  },
  {
    href: "/approvals",
    labelKey: "approvals",
    group: "execution",
    owner: "Sharvari",
    icon: CheckCircle2,
    summary: "Human-in-the-loop sign-off queue for sensitive actions",
  },
  {
    href: "/evidence",
    labelKey: "evidence",
    group: "execution",
    owner: "Sharvari",
    icon: Camera,
    summary: "Photo verification, packaging proofs, and dispatch receipts",
  },
];

export const NAV_GROUP_ORDER: NavGroupKey[] = ["core", "planning", "execution"];
