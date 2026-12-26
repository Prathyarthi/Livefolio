"use client";

import { useState, type FormEvent } from "react";
import { Bookmark } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useChangeViews, useSavedViews } from "@/features/jobs/api/use-job-board";

export function SavedViewsMenu({
  orgSlug,
  current,
  onOpen,
}: {
  orgSlug: string;
  /** What the page shows now, in the form views are saved in. */
  current: string;
  onOpen: (query: string) => void;
}) {
  const { data, error, refetch } = useSavedViews(orgSlug);
  const change = useChangeViews(orgSlug);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const views = data?.views ?? [];
  const active = views.find((view) => view.query === current);

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await change.mutateAsync({ save: { name, query: current } });
      setNaming(false);
      toast.success("View saved");
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : "The view was not saved");
    }
  }

  async function remove(id: string) {
    try {
      await change.mutateAsync({ delete: id });
      toast.success("View deleted");
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : "The view was not deleted");
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="max-w-48">
            <Bookmark data-icon="inline-start" aria-hidden />
            <span className="truncate">{active?.name ?? "Views"}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-96 max-w-72 min-w-52 overflow-y-auto">
          {views.map((view) => (
            <DropdownMenuCheckboxItem
              key={view.id}
              checked={view.id === active?.id}
              onCheckedChange={() => onOpen(view.query)}
            >
              <span className="truncate">{view.name}</span>
            </DropdownMenuCheckboxItem>
          ))}
          {error && !data ? (
            <DropdownMenuItem onSelect={() => void refetch()}>
              Couldn&apos;t load your views. Try again
            </DropdownMenuItem>
          ) : null}
          {views.length > 0 || (error && !data) ? <DropdownMenuSeparator /> : null}
          {active ? (
            <DropdownMenuItem variant="destructive" onSelect={() => void remove(active.id)}>
              <span className="truncate">Delete {active.name}</span>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onSelect={() => {
                setName("");
                setNaming(true);
              }}
            >
              Save this view…
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={naming} onOpenChange={setNaming}>
        <DialogContent className="sm:max-w-sm">
          <form onSubmit={save} className="flex flex-col gap-5">
            <DialogHeader>
              <DialogTitle>Save this view</DialogTitle>
              <DialogDescription>
                Keeps the filters, search and layout you have now. Only you can see it.
              </DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor="view-name">Name</FieldLabel>
              <Input
                id="view-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
                required
                autoFocus
                placeholder="Urgent engineering roles"
              />
            </Field>
            <DialogFooter>
              <Button type="submit" disabled={!name.trim() || change.isPending}>
                {change.isPending ? "Saving…" : "Save view"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
