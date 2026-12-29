import type { ReactNode } from "react";
import { FieldDescription, FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="border-t border-border-default pt-8 first:border-t-0 first:pt-0">
      <FieldSet className="min-w-0 gap-4">
        <FieldLegend
          variant="label"
          className={cn("font-semibold", description ? "mb-1" : "mb-3")}
        >
          {title}
        </FieldLegend>
        {description ? <FieldDescription>{description}</FieldDescription> : null}
        <FieldGroup className="gap-4">{children}</FieldGroup>
      </FieldSet>
    </div>
  );
}
