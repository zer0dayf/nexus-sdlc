"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/app/lib/utils";
import { Cpu, LayoutDashboard, Store, Settings } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Canvas", icon: <LayoutDashboard size={14} /> },
  { href: "/hub", label: "Hub", icon: <Store size={14} /> },
  { href: "/settings", label: "Settings", icon: <Settings size={14} /> },
];

export function NavBar() {
  const pathname = usePathname();

  return (
    <header className="flex items-center justify-between px-6 py-3 border-b border-zinc-800 bg-zinc-950/80 backdrop-blur-sm flex-shrink-0 z-50">
      <div className="flex items-center gap-6">
        <Link href="/" className="flex items-center gap-2">
          <Cpu size={20} className="text-violet-400" />
          <span className="text-base font-bold text-zinc-100 tracking-tight">Nexus-SDLC</span>
        </Link>

        <nav className="flex items-center gap-1">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                pathname === item.href
                  ? "bg-violet-600/20 text-violet-300"
                  : "text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800"
              )}
            >
              {item.icon}
              {item.label}
            </Link>
          ))}
        </nav>
      </div>

      <span className="text-xs text-zinc-600">AI Orchestration Framework</span>
    </header>
  );
}
