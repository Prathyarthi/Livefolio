"use client";

import { useRecruiterStageLook } from "@/features/landing/components/recruiter-stage-look";
import { Card } from "@/features/landing/stageshow/kit/parts/Card";
import { Stage } from "@/features/landing/stageshow/kit/stage";
import { Text, Window } from "@/features/landing/stageshow/kit/window";
import "./own-site-still.css";

// Someone's own site, in a look that is clearly theirs and not a Livefolio
// template. The card in front is the choice from the dashboard that makes it
// the portfolio recruiters open.

const CHOICES = [
  { title: "Livefolio profile", detail: "maya.livefolio.me", selected: false },
  { title: "My portfolio site", detail: "mayarao.dev", selected: true },
] as const;

function Posters() {
  return (
    <div className="oss-posters">
      <svg viewBox="0 0 200 150" className="oss-poster" data-tone="clay" aria-hidden>
        <circle cx="100" cy="150" r="104" />
        <circle cx="100" cy="150" r="74" />
        <circle cx="100" cy="150" r="44" />
      </svg>
      <svg viewBox="0 0 200 150" className="oss-poster" data-tone="sky" aria-hidden>
        <path d="M0 104c34-30 66-30 100 0s66 30 100 0v50H0z" />
        <circle cx="146" cy="46" r="20" />
      </svg>
      <svg viewBox="0 0 200 150" className="oss-poster" data-tone="butter" aria-hidden>
        <rect x="34" y="66" width="28" height="84" />
        <rect x="86" y="34" width="28" height="116" />
        <rect x="138" y="88" width="28" height="62" />
      </svg>
    </div>
  );
}

export function OwnSiteStill() {
  const look = useRecruiterStageLook();
  return (
    <Stage
      width={1040}
      height={392}
      compact={{ below: 640, width: 358, height: 524 }}
      {...look}
      className="oss"
    >
      {() => (
        <>
          <Window url="mayarao.dev" className="oss-window">
            <div className="oss-site">
              <div className="oss-nav">
                <Text className="oss-nav__name">Maya Rao</Text>
                <span className="oss-nav__links">
                  <Text>Work</Text>
                  <Text>Notes</Text>
                </span>
              </div>
              <p className="oss-headline">I make maps for places that keep changing.</p>
              <Posters />
            </div>
          </Window>
          <Card lift pad="medium" gap={12} className="oss-choice">
            <Text className="oss-choice__label">Primary portfolio</Text>
            {CHOICES.map((choice) => (
              <div
                key={choice.title}
                className="oss-option"
                data-selected={choice.selected || undefined}
              >
                <span className="oss-radio" />
                <span className="oss-option__text">
                  <Text className="oss-option__title">{choice.title}</Text>
                  <Text className="oss-option__detail">{choice.detail}</Text>
                </span>
              </div>
            ))}
          </Card>
        </>
      )}
    </Stage>
  );
}
