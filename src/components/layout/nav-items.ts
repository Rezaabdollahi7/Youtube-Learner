import { Cpu, Home, Library, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "داشبورد", icon: Home },
  { href: "/videos", label: "ویدیوهای من", icon: Library },
  { href: "/settings/ai", label: "هوش مصنوعی", icon: Cpu },
];

export const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
