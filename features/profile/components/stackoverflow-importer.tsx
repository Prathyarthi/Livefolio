"use client";

import { useState } from "react";
import { toast } from "sonner";
import { StackOverflowIcon } from "@/components/icons";
import {
  useFetchStackOverflow,
  useImportStackOverflow,
} from "@/features/profile/api/use-stackoverflow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, Download, Loader2, Search } from "lucide-react";
import { RichText } from "@/components/rich-text";
import type { StackOverflowProfile } from "@/lib/stackoverflow";

function formatDate(dateStr: string) {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const IMPORT_LIST_BATCH_SIZE = 5;

export function StackOverflowImporter() {
  const [query, setQuery] = useState("");
  const [data, setData] = useState<StackOverflowProfile | null>(null);
  const [selectedUrls, setSelectedUrls] = useState<string[]>([]);
  const [visibleCount, setVisibleCount] = useState(IMPORT_LIST_BATCH_SIZE);
  const fetchProfile = useFetchStackOverflow();
  const importProfile = useImportStackOverflow();

  const handleFetch = async () => {
    if (!query.trim()) {
      toast.error("Enter a Stack Overflow name, user id, or profile URL");
      return;
    }
    try {
      const result = await fetchProfile.mutateAsync(query.trim());
      setData(result);
      setSelectedUrls(result.answers.map((answer) => answer.url));
      setVisibleCount(IMPORT_LIST_BATCH_SIZE);
      toast.success(`Found ${result.username}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to fetch Stack Overflow");
    }
  };

  const toggle = (url: string) => {
    setSelectedUrls((prev) =>
      prev.includes(url) ? prev.filter((item) => item !== url) : [...prev, url],
    );
  };

  const selectAll = () => {
    if (!data) return;
    setSelectedUrls(data.answers.map((answer) => answer.url));
  };

  const deselectAll = () => {
    setSelectedUrls([]);
  };

  const handleImport = async () => {
    if (!data || selectedUrls.length === 0) return;
    try {
      const selected = new Set(selectedUrls);
      const result = await importProfile.mutateAsync({
        ...data,
        answers: data.answers.filter((answer) => selected.has(answer.url)),
      });
      toast.success(
        result.imported > 0
          ? `Imported ${result.imported} articles from Stack Overflow`
          : "Saved Stack Overflow stats"
      );
      setData(null);
      setQuery("");
      setSelectedUrls([]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to import Stack Overflow");
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <StackOverflowIcon className="h-5 w-5" />
            Import from Stack Overflow
          </CardTitle>
          <CardDescription>
            Enter a display name, numeric user id, or profile URL. Reputation is saved
            with your profile, and you can add top answers to your articles.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex gap-3">
            <div className="flex-1">
              <Label htmlFor="stackoverflow-user" className="sr-only">
                Stack Overflow user
              </Label>
              <Input
                id="stackoverflow-user"
                placeholder="name, 22656, or profile URL"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void handleFetch();
                }}
                disabled={fetchProfile.isPending}
              />
            </div>
            <Button
              onClick={() => void handleFetch()}
              disabled={fetchProfile.isPending || !query.trim()}
            >
              {fetchProfile.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Search className="mr-2 h-4 w-4" />
              )}
              Fetch
            </Button>
          </div>
        </CardContent>
      </Card>

      {data ? (
        <>
          <Card>
            <CardContent className="pt-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-light text-2xl font-bold text-brand-primary">
                    {data.username[0]?.toUpperCase() || "S"}
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold">{data.username}</h3>
                    <p className="text-sm text-muted-foreground">
                      {data.reputation.toLocaleString()} reputation · {data.answerCount.toLocaleString()} answers
                    </p>
                  </div>
                </div>
                <div className="flex gap-2 text-sm">
                  <Badge className="bg-[#ffcc01] text-black hover:bg-[#ffcc01]">
                    {data.goldBadges} gold
                  </Badge>
                  <Badge className="bg-[#b4b8bc] text-black hover:bg-[#b4b8bc]">
                    {data.silverBadges} silver
                  </Badge>
                  <Badge className="bg-[#d1a684] text-black hover:bg-[#d1a684]">
                    {data.bronzeBadges} bronze
                  </Badge>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-semibold">Articles ({data.answers.length})</h3>
              <div className="flex flex-wrap items-center gap-2">
                {data.answers.length > 0 ? (
                  <Button
                    onClick={() => void handleImport()}
                    disabled={selectedUrls.length === 0 || importProfile.isPending}
                  >
                    {importProfile.isPending ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="mr-2 h-4 w-4" />
                    )}
                    Import {selectedUrls.length} article
                    {selectedUrls.length === 1 ? "" : "s"}
                  </Button>
                ) : null}
                <Button variant="ghost" size="sm" onClick={selectAll}>
                  Select all
                </Button>
                <Button variant="ghost" size="sm" onClick={deselectAll}>
                  Deselect all
                </Button>
              </div>
            </div>

            {data.answers.length === 0 ? (
              <p className="text-sm text-muted-foreground">No articles found for this account.</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {data.answers.slice(0, visibleCount).map((answer) => (
                  <Card
                    key={answer.url}
                    className={`cursor-pointer transition-colors ${
                      selectedUrls.includes(answer.url)
                        ? "border-primary bg-primary/5"
                        : "hover:bg-muted/50"
                    }`}
                    onClick={() => toggle(answer.url)}
                  >
                    <CardContent className="pt-4 pb-4">
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={selectedUrls.includes(answer.url)}
                          onChange={() => toggle(answer.url)}
                          onClick={(event) => event.stopPropagation()}
                          className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-input accent-primary"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm font-medium leading-tight">
                            {answer.title}
                          </p>
                          {answer.description ? (
                            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                              <RichText text={answer.description} />
                            </p>
                          ) : null}
                          {answer.publishedAt ? (
                            <div className="mt-2 flex flex-wrap items-center gap-3">
                              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Calendar className="h-3 w-3" />
                                {formatDate(answer.publishedAt)}
                              </span>
                            </div>
                          ) : null}
                          {answer.tags.length > 0 ? (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {answer.tags.slice(0, 3).map((tag) => (
                                <Badge key={tag} variant="outline" className="text-xs">
                                  {tag}
                                </Badge>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {visibleCount < data.answers.length ? (
              <div className="flex justify-center pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setVisibleCount((count) =>
                      Math.min(count + IMPORT_LIST_BATCH_SIZE, data.answers.length)
                    )
                  }
                >
                  Show more ({data.answers.length - visibleCount} remaining)
                </Button>
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
