"use client";

import type { ReactNode } from "react";
import { useParams } from "next/navigation";
import { PlanGate } from "@/features/organization/components/plan-gate";

export default function ReportsLayout({ children }: { children: ReactNode }) {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  return (
    <PlanGate orgSlug={orgSlug} feature="reports">
      {children}
    </PlanGate>
  );
}
