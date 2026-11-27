"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/contributions", label: "Contributions" },
  { href: "/members", label: "Members" },
  { href: "/governance", label: "Governance" },
];

export function NavLinks() {
  const pathname = usePathname();

  return (
    <nav className="flex items-center gap-1 text-sm">
      {NAV_ITEMS.map((item) => {
        const isActive =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            className={`px-3.5 py-1.5 rounded-full transition ${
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
