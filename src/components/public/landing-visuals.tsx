import { Code2, Layers, Rocket } from "lucide-react";

/**
 * 3-tier progressive learning pyramid matching the KS-MA-JUNE-FIRST hero design.
 */
export function LearningPyramid() {
  return (
    <div className="mx-auto flex w-full max-w-[460px] flex-col items-center gap-2.5 select-none">
      {/* Tier 03: Advanced Level */}
      <div
        className="relative flex w-[60%] min-w-[230px] flex-col items-center justify-end px-5 pb-3 pt-7 text-center shadow-md sm:w-[58%] sm:min-w-[250px]"
        style={{
          clipPath: "polygon(50% 0%, 100% 100%, 0% 100%)",
          background: "linear-gradient(180deg, #f3f5f8 0%, #dce2e9 100%)",
          minHeight: "148px",
        }}
      >
        <div className="mb-1.5 flex h-10 w-10 items-center justify-center rounded-full border border-slate-300/80 bg-white text-slate-900 shadow-sm">
          <Rocket className="h-5 w-5" strokeWidth={1.9} />
        </div>
        <div className="font-heading text-[13px] font-extrabold leading-tight tracking-tight text-slate-900 sm:text-sm">
          ADVANCED
          <br />
          LEVEL
        </div>
        <p className="mt-1 max-w-[140px] text-[10px] leading-snug text-slate-700">
          Build Scalable, Real-World &amp; AI-Powered Applications
        </p>
        <span className="mt-2 rounded bg-slate-700 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-white">
          03
        </span>
      </div>

      {/* Tier 02: Intermediate Level */}
      <div
        className="relative flex w-[82%] min-w-[290px] items-center justify-between gap-2.5 px-7 py-4 text-left shadow-md sm:px-9"
        style={{
          clipPath: "polygon(9% 0%, 91% 0%, 100% 100%, 0% 100%)",
          background: "linear-gradient(135deg, #b0c2cf 0%, #7d96a8 65%, #5b7486 100%)",
        }}
      >
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-300/70 bg-white text-slate-900 shadow-sm">
          <Code2 className="h-5 w-5" strokeWidth={1.9} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-heading text-xs font-extrabold uppercase leading-tight tracking-tight text-slate-900 sm:text-[13px]">
            Intermediate
            <br />
            Level
          </div>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-900/80 sm:text-[11px]">
            Build, Connect &amp; Apply Skills in Real Projects
          </p>
        </div>
        <span className="font-heading text-xl font-extrabold tracking-tight text-white/95 sm:text-2xl">
          02
        </span>
      </div>

      {/* Tier 01: Foundation Level */}
      <div
        className="relative flex w-full items-center justify-between gap-3 px-8 py-5 text-left shadow-lg sm:px-11"
        style={{
          clipPath: "polygon(7% 0%, 93% 0%, 100% 100%, 0% 100%)",
          background: "linear-gradient(135deg, #1b7285 0%, #0d5868 65%, #07414f 100%)",
        }}
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white text-slate-900 shadow-sm">
          <Layers className="h-6 w-6" strokeWidth={1.9} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-heading text-sm font-extrabold uppercase leading-tight tracking-tight text-white sm:text-[15px]">
            Foundation
            <br />
            Level
          </div>
          <p className="mt-0.5 text-[10px] leading-snug text-white/85 sm:text-[11px]">
            Build Strong Fundamentals &amp; Start Building with AI
          </p>
        </div>
        <span className="font-heading text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          01
        </span>
      </div>
    </div>
  );
}

/**
 * Isolated floating tech-stack graphic for "Skills Without Connectivity".
 */
export function WithoutConnectivityGraphic() {
  return (
    <div className="relative h-40 w-44 shrink-0 select-none sm:h-44 sm:w-52">
      <svg viewBox="0 0 210 175" className="h-full w-full" aria-hidden="true">
        {/* Dashed disconnected loops */}
        <path
          d="M 48 62 Q 70 118 118 122"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="3 4"
          className="text-muted-foreground/45"
        />
        <path
          d="M 118 45 Q 158 55 150 115"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="3 4"
          className="text-muted-foreground/45"
        />

        {/* Question marks */}
        <text x="58" y="34" fontSize="18" fontWeight="700" className="fill-foreground/80">?</text>
        <text x="128" y="25" fontSize="18" fontWeight="700" className="fill-foreground/80">?</text>
        <text x="166" y="128" fontSize="18" fontWeight="700" className="fill-foreground/80">?</text>
        <text x="18" y="124" fontSize="18" fontWeight="700" className="fill-foreground/80">?</text>
        <text x="90" y="96" fontSize="15" fontWeight="700" className="fill-foreground/75">?</text>

        {/* Python badge */}
        <g transform="translate(14,44)">
          <rect width="46" height="44" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.2" />
          <circle cx="19" cy="14" r="5" fill="#3776AB" />
          <circle cx="27" cy="20" r="5" fill="#FFD43B" />
          <text x="23" y="36" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#0f172a">Python</text>
        </g>

        {/* HTML 5 badge */}
        <g transform="translate(70,18)">
          <rect width="46" height="46" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.2" />
          <text x="23" y="15" textAnchor="middle" fontSize="7" fontWeight="800" fill="#0f172a">HTML</text>
          <rect x="13" y="18" width="20" height="20" rx="3" fill="#E34F26" />
          <text x="23" y="33" textAnchor="middle" fontSize="13" fontWeight="800" fill="#ffffff">5</text>
        </g>

        {/* CSS 3 badge */}
        <g transform="translate(124,28)">
          <rect width="46" height="46" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.2" />
          <text x="23" y="15" textAnchor="middle" fontSize="7" fontWeight="800" fill="#0f172a">CSS</text>
          <rect x="13" y="18" width="20" height="20" rx="3" fill="#1572B6" />
          <text x="23" y="33" textAnchor="middle" fontSize="13" fontWeight="800" fill="#ffffff">3</text>
        </g>

        {/* SQL badge */}
        <g transform="translate(36,100)">
          <rect width="46" height="46" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.2" />
          <rect x="11" y="9" width="24" height="17" rx="3" fill="#0284c7" />
          <text x="23" y="21" textAnchor="middle" fontSize="8" fontWeight="800" fill="#ffffff">SQL</text>
          <text x="23" y="38" textAnchor="middle" fontSize="9" fontWeight="700" fill="#0f172a">SQL</text>
        </g>

        {/* AI badge */}
        <g transform="translate(96,108)">
          <rect width="48" height="48" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.2" />
          <rect x="12" y="12" width="24" height="24" rx="5" fill="#7c3aed" />
          <text x="24" y="29" textAnchor="middle" fontSize="12" fontWeight="800" fill="#ffffff">AI</text>
        </g>

        {/* JS badge */}
        <g transform="translate(154,70)">
          <rect width="44" height="44" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.2" />
          <rect x="8" y="8" width="28" height="28" rx="4" fill="#F7DF1E" />
          <text x="22" y="29" textAnchor="middle" fontSize="14" fontWeight="800" fill="#111827">JS</text>
        </g>
      </svg>
    </div>
  );
}

/**
 * Connected ring tech-stack graphic for "Skills With Connectivity".
 */
export function WithConnectivityGraphic() {
  return (
    <div className="relative h-40 w-44 shrink-0 select-none sm:h-44 sm:w-52">
      <svg viewBox="0 0 210 175" className="h-full w-full" aria-hidden="true">
        {/* Green connecting ring */}
        <circle
          cx="105"
          cy="88"
          r="59"
          fill="none"
          stroke="#22c55e"
          strokeWidth="3"
          opacity="0.85"
        />

        {/* Center laptop icon */}
        <g transform="translate(75,64)">
          <rect x="6" y="4" width="48" height="32" rx="4" fill="#0f172a" stroke="#e2e8f0" strokeWidth="1.5" />
          <rect x="10" y="8" width="40" height="24" rx="2" fill="#86198f" opacity="0.9" />
          <text x="30" y="25" textAnchor="middle" fontSize="13" fontWeight="800" fill="#ffffff">&lt;/&gt;</text>
          <path d="M0 39 H60 L56 44 H4 Z" fill="#1e293b" />
        </g>

        {/* Python (top-left) */}
        <g transform="translate(26,38)">
          <circle cx="22" cy="22" r="22" fill="#ffffff" stroke="#dcfce7" strokeWidth="2" />
          <circle cx="19" cy="14" r="5" fill="#3776AB" />
          <circle cx="26" cy="20" r="5" fill="#FFD43B" />
          <text x="22" y="34" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#0f172a">Python</text>
        </g>

        {/* HTML 5 (top) */}
        <g transform="translate(83,7)">
          <circle cx="22" cy="22" r="22" fill="#ffffff" stroke="#dcfce7" strokeWidth="2" />
          <text x="22" y="13" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#0f172a">HTML</text>
          <rect x="13" y="16" width="18" height="18" rx="3" fill="#E34F26" />
          <text x="22" y="30" textAnchor="middle" fontSize="12" fontWeight="800" fill="#ffffff">5</text>
        </g>

        {/* CSS 3 (top-right) */}
        <g transform="translate(136,22)">
          <circle cx="22" cy="22" r="22" fill="#ffffff" stroke="#dcfce7" strokeWidth="2" />
          <text x="22" y="13" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#0f172a">CSS</text>
          <rect x="13" y="16" width="18" height="18" rx="3" fill="#1572B6" />
          <text x="22" y="30" textAnchor="middle" fontSize="12" fontWeight="800" fill="#ffffff">3</text>
        </g>

        {/* JS (right) */}
        <g transform="translate(154,70)">
          <circle cx="22" cy="22" r="22" fill="#ffffff" stroke="#dcfce7" strokeWidth="2" />
          <rect x="9" y="9" width="26" height="26" rx="4" fill="#F7DF1E" />
          <text x="22" y="28" textAnchor="middle" fontSize="13" fontWeight="800" fill="#111827">JS</text>
        </g>

        {/* AI (bottom-right) */}
        <g transform="translate(115,114)">
          <circle cx="22" cy="22" r="22" fill="#ffffff" stroke="#dcfce7" strokeWidth="2" />
          <rect x="10" y="10" width="24" height="24" rx="5" fill="#7c3aed" />
          <text x="22" y="27" textAnchor="middle" fontSize="12" fontWeight="800" fill="#ffffff">AI</text>
        </g>

        {/* SQL (bottom-left) */}
        <g transform="translate(49,106)">
          <circle cx="22" cy="22" r="22" fill="#ffffff" stroke="#dcfce7" strokeWidth="2" />
          <rect x="10" y="8" width="24" height="16" rx="3" fill="#0284c7" />
          <text x="22" y="19" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#ffffff">SQL</text>
          <text x="22" y="34" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#0f172a">SQL</text>
        </g>
      </svg>
    </div>
  );
}
