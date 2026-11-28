"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/projects", label: "Projects" },
  { href: "/contributions", label: "Contributions" },
  { href: "/members", label: "Members" },
  { href: "/disputes", label: "Disputes" },
  { href: "/treasury", label: "Treasury" },
  { href: "/architecture", label: "Architecture" },
];

export function NavLinks() {
  const pathname = usePathname();

  return (
    <nav className="flex items-center gap-0.5 text-xs lg:text-[13px] overflow-x-auto no-scrollbar">
      {NAV_ITEMS.map((item) => {
        const isActive =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            className={`px-2.5 py-1.5 rounded-full transition whitespace-nowrap ${
              isActive
                ? "bg-indigo-900 text-white font-medium shadow-sm"
                : "text-stone-600 hover:text-indigo-950 hover:bg-indigo-50/60"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
