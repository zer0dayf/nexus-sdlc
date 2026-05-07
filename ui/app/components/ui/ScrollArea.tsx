"use client";

import { cn } from "@/app/lib/utils";

export function ScrollArea({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("overflow-y-auto scrollbar-thin scrollbar-thumb-zinc-700 scrollbar-track-transparent", className)}>
      {children}
    </div>
  );
}
