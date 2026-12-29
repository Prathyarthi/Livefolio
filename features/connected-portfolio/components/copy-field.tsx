"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function CopyField({
  id,
  label,
  value,
  multiline = false,
}: {
  id: string;
  label: string;
  value: string;
  multiline?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`${label} copied`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy. Select the text and copy it manually.");
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs text-text-secondary">
        {label}
      </Label>
      <div className="flex items-start gap-2">
        {multiline ? (
          <Textarea
            id={id}
            value={value}
            readOnly
            rows={3}
            spellCheck={false}
            className="min-h-0 resize-none font-mono text-xs leading-relaxed"
            onFocus={(e) => e.currentTarget.select()}
          />
        ) : (
          <Input
            id={id}
            value={value}
            readOnly
            spellCheck={false}
            className="font-mono text-xs"
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          onClick={copy}
          aria-label={`Copy ${label.toLowerCase()}`}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
    </div>
  );
}
