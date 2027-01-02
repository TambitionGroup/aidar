// The drawings as elements: the icons, the mark, and the art of each theme.
import type { ReactNode } from "react";
import type { Theme } from "./appearance.ts";
import { type IconName, PATHS } from "./paths.ts";

export type { IconName };

export const Icon = ({ name, size = 18 }: { name: IconName; size?: number }) => (
  <svg className="icon" data-size={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

/** The A mark: an A drawn as the legs of a compass with a leaf at the top, inside a fine ring. */
export const Mark = () => (
  <svg className="mark" viewBox="0 0 34 34" aria-hidden="true">
    <circle cx="17" cy="17" r="15.8" />
    <circle cx="17" cy="17" r="13.4" strokeWidth=".5" opacity=".7" />
    <path d="M17 8.5 10.5 26M17 8.5 23.5 26" strokeWidth="2.1" />
    <path d="M12.7 20c2.8-1.5 5.8-1.5 8.6 0" strokeWidth="1.6" />
    <path d="M17 4.600c1.5 1.3 1.5 3 0 4.3-1.5-1.3-1.5-3 0-4.300z" className="leaf" />
  </svg>
);

type Drawing = { place: string; body: ReactNode };
const LINES = { fill: "none", stroke: "var(--accent)" };
const ART: Record<Theme, Drawing> = {
  // An arcade and a cornice.
  classical: {
    place: "xMaxYMin slice",
    body: (
      <g {...LINES} strokeWidth=".7" opacity=".42">
        <path d="M92 150V58M112 150V58M132 150V58M152 150V58M172 150V58M192 150V58" />
        <path d="M86 58h112M86 52h112M92 52c0-13 9-20 20-20s20 7 20 20M132 52c0-13 9-20 20-20s20 7 20 20M172 52c0-13 9-20 20-20" />
        <path d="M80 26h120M84 20h116M142 20V8l30-6" />
      </g>
    ),
  },
  // Two windows with light behind the glass.
  grace: {
    place: "xMaxYMin slice",
    body: (
      <>
        <g {...LINES} strokeWidth=".8" opacity=".5">
          <path d="M120 150V62c0-22 14-40 30-48 16 8 30 26 30 48v88M150 14v136M120 78h60M120 112h60" />
          <path d="M135 150V70c0-13 7-24 15-30 8 6 15 17 15 30v80" />
          <circle cx="150" cy="40" r="10" />
          <path d="M72 150V86c0-16 9-28 20-34 11 6 20 18 20 34v64M92 52v98M72 104h40" />
        </g>
        <g opacity=".16">
          <path d="M135 78h15v34h-15z" fill="#e6c17a" />
          <path d="M150 112h15v38h-15zM92 104h20v46H92z" fill="#b9d2f2" />
          <path d="M150 78h15v34h-15z" fill="#d98a8a" />
        </g>
      </>
    ),
  },
  // The skyline of the city with a few flakes.
  winter: {
    place: "xMaxYMax slice",
    body: (
      <>
        <path
          fill="var(--accent)"
          opacity=".22"
          d="M60 150v-38h10v-14h8v52zM82 150V92h14v58zM100 150v-70h9v-12h7v82zM121 150V60h3V22h1.5v38h3v90zM134 150v-58h12v58zM150 150v-84h10v-10h8v94zM172 150v-46h14v46zM188 150v-64h12v64z"
        />
        <path
          stroke="var(--on-brand)"
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity=".5"
          d="M70 30h.01M96 58h.01M142 34h.01M168 20h.01M186 52h.01M112 18h.01M156 50h.01M84 78h.01"
        />
      </>
    ),
  },
};
/** The drawing in the header band, one for each theme. Decoration only: it carries no information. */
export const Art = ({ theme }: { theme: Theme }) => (
  <svg className="art" viewBox="0 0 200 150" preserveAspectRatio={ART[theme].place} aria-hidden="true">
    {ART[theme].body}
  </svg>
);
