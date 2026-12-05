import type { ComponentType } from "react";
import {
  CodeforcesIcon,
  DevtoIcon,
  HashnodeIcon,
  LeetCodeMark,
  LinkedinIcon,
  StackOverflowIcon,
} from "@/components/icons";
import {
  GitHubIcon,
  MediumIcon,
} from "@/features/landing/components/integration-icons";
import { integrations } from "@/lib/site";
import { cn } from "@/lib/utils";

type IntegrationId = (typeof integrations)[number]["id"];

const ICONS: Record<IntegrationId, ComponentType<{ className?: string }>> = {
  github: GitHubIcon,
  medium: MediumIcon,
  devto: DevtoIcon,
  hashnode: HashnodeIcon,
  leetcode: LeetCodeMark,
  stackoverflow: StackOverflowIcon,
  codeforces: CodeforcesIcon,
  linkedin: LinkedinIcon,
};

/** Brand tint on the shared currentColor marks. No extra logo artwork. */
const ICON_CLASS: Record<IntegrationId, string> = {
  github: "text-[#24292f] dark:text-white",
  medium: "text-black dark:text-white",
  devto: "text-[#0a0a0a] dark:text-white",
  hashnode: "text-[#2962ff]",
  leetcode: "text-[#FFA116]",
  stackoverflow: "text-[#f48024]",
  codeforces: "text-[#1f8acb]",
  linkedin: "text-[#0a66c2]",
};

/** Platforms shown in the compact end-of-hero strip (truthful, not customers). */
const HERO_PLATFORM_IDS = [
  "github",
  "medium",
  "devto",
  "leetcode",
  "stackoverflow",
  "hashnode",
  "codeforces",
  "linkedin",
] as const;

/**
 * Compact proof strip inside the hero — caption + inline platform marks.
 * Not fabricated endorsements; only platforms Livefolio actually connects.
 */
export function HeroPlatformStrip() {
  const platforms = integrations.filter((p) =>
    (HERO_PLATFORM_IDS as readonly string[]).includes(p.id),
  );

  return (
    <div className="relative z-[1] mx-auto mt-12 w-full max-w-[68rem] sm:mt-24">
      <p className="text-center text-[15px] text-text-muted sm:text-[16px]">
        Connect the tools you already use
      </p>
      <ul className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-3 sm:gap-x-6 lg:flex-nowrap lg:gap-x-7">
        {platforms.map((platform) => {
          const Icon = ICONS[platform.id];
          return (
            <li
              key={platform.id}
              className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap text-text-secondary"
            >
              <Icon
                className={cn(
                  "h-6 w-6 shrink-0 sm:h-7 sm:w-7",
                  ICON_CLASS[platform.id],
                )}
              />
              <span className="text-[15px] font-medium tracking-[-0.01em] sm:text-[17px]">
                {platform.name}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** @deprecated Prefer HeroPlatformStrip inside Hero — kept for rare imports. */
export function PlatformProof() {
  return <HeroPlatformStrip />;
}
