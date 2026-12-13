"use client";

import { Panel } from "@/features/organization/components/workspace-ui";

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
    <Panel className="space-y-3 p-4 md:p-6" as="section">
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
    </Panel>
  );
}