"use client";

import { Card, CardContent } from "@/components/ui/card";

export function AgentProgress({
  title,
  steps,
  activeIndex,
}: {
  title: string;
  steps: string[];
  activeIndex: number;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
      <p className="font-medium text-text-primary" aria-live="polite">
        {title}
      </p>
      <ol className="space-y-2">
        {steps.map((step, index) => {
          const done = index < activeIndex;
          const current = index === activeIndex;
          return (
            <li
              key={step}
              className={
                current
                  ? "text-body-sm text-text-primary"
                  : done
                    ? "text-body-sm text-text-secondary"
                    : "text-body-sm text-text-muted"
              }
            >
              {done ? "Done · " : current ? "Now · " : ""}
              {step}
            </li>
          );
        })}
      </ol>
    </CardContent>
    </Card>
  );
}
