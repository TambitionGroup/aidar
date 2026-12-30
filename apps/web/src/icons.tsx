// The drawings of the design: 24 x 24, in the colour of the text. Each status has a shape of its own.
const PATHS = {
  sun: "M12 2.5v2.5M12 19v2.500M2.5 12H5M19 12h2.500M5.3 5.300l1.8 1.800M16.9 16.900l1.8 1.800M5.3 18.700l1.8-1.800M16.9 7.100l1.8-1.800M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
  calendar:
    "M6 5h12a2.5 2.5 0 0 1 2.5 2.500V18a2.5 2.5 0 0 1-2.5 2.500H6A2.5 2.5 0 0 1 3.5 18V7.500A2.5 2.5 0 0 1 6 5zM3.5 10h17M8 3v4M16 3v4",
  book: "M12 6.500c-2-1.6-4.6-2-8-2v13c3.4 0 6 .4 8 2 2-1.6 4.6-2 8-2v-13c-3.4 0-6 .4-8 2zM12 6.500v13",
  heart:
    "M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10zM7 12.500h2.500l1.3-2.5 2 4.5 1.2-2H17",
  inbox: "M4 13.5 6.5 5h11L20 13.500V19H4zM4 13.500h4.500a3.5 3.5 0 0 0 7 0H20",
  search: "M17 10.500a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM15.5 15.500l5 5",
  chevron: "m9 5 7 7-7 7",
  back: "m15 5-7 7 7 7",
  close: "M6 6l12 12M18 6 6 18",
  external: "M14 4h6v6M20 4l-9 9M18 13.500V20H4V6h6.5",
  document: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  mail: "M5 5.500h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM3.5 7l8.5 6.500L20.5 7",
  bell: "M6 16.500V11a6 6 0 0 1 12 0v5.500l1.5 2h-15zM10 20.500a2 2 0 0 0 4 0",
  refresh: "M20 5v5h-5M4 19v-5h5M19.4 10A8 8 0 0 0 5.2 8.200L4 10M4.6 14a8 8 0 0 0 14.2 1.800L20 14",
  overdue: "M12 3.5 22 20.500H2zM12 10v4.500M12 17.300v.2",
  clock: "M20.8 12a8.8 8.8 0 1 1-17.6 0 8.8 8.8 0 0 1 17.6 0zM12 7v5.200l3.5 2",
  waiting:
    "M6.5 3.500h11M6.5 20.500h11M7.5 3.500c0 5 9 5.5 9 8.500s-9 3.5-9 8.500M16.5 3.500c0 5-9 5.5-9 8.500s9 3.5 9 8.5",
  approval: "M12 3 4.5 6v5.500c0 4.5 3 8 7.5 9.5 4.5-1.5 7.5-5 7.5-9.500V6zM8.5 12l2.5 2.5 4.5-5",
  pending: "M20.8 12a8.8 8.8 0 1 1-17.6 0 8.8 8.8 0 0 1 17.6 0zM8 12h.01M12 12h.01M16 12h.01",
  check: "M20.8 12a8.8 8.8 0 1 1-17.6 0 8.8 8.8 0 0 1 17.6 0zM8 12.300l2.8 2.8 5.4-5.6",
  suggestion: "M12 3 21 12 12 21 3 12z",
  unknown:
    "M20.8 12a8.8 8.8 0 1 1-17.6 0 8.8 8.8 0 0 1 17.6 0zM9.8 9.600a2.3 2.3 0 1 1 3.4 2c-.8.5-1.2 1-1.2 1.900M12 16.600v.2",
  stale: "M4 12a8 8 0 1 0 2.5-5.800L4 8.500M4 4v4.500h4.500M12 8v4.500l3 1.8",
  partial: "M20.8 12a8.8 8.8 0 1 1-17.6 0 8.8 8.8 0 0 1 17.6 0zM12 3.200v17.600M8.5 4.500v15M5.5 7v10",
  failed: "M8.3 3h7.400L21 8.300v7.400L15.7 21H8.300L3 15.700V8.300zM9 9l6 6M15 9l-6 6",
} as const;
export type IconName = keyof typeof PATHS;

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

/** Arches in the header band. Decoration only: it carries no information. */
export const Arches = () => (
  <svg className="arches" viewBox="0 0 200 150" preserveAspectRatio="xMaxYMin slice" aria-hidden="true">
    <path d="M92 150V58M112 150V58M132 150V58M152 150V58M172 150V58M192 150V58" />
    <path d="M86 58h112M86 52h112M92 52c0-13 9-20 20-20s20 7 20 20M132 52c0-13 9-20 20-20s20 7 20 20M172 52c0-13 9-20 20-20" />
    <path d="M80 26h120M84 20h116M142 20V8l30-6" />
  </svg>
);
