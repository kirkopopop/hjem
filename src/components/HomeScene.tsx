import { sky } from "@/lib/daylight";

/** The picture in Home's banner: the house, with the sun or moon where it is right now. After dark the windows are lit. */
export function HomeScene({ now }: { now: Date }) {
  const { day, t } = sky(now);
  const x = 214 + 104 * t;
  const y = 126 - 40 * Math.sin(Math.PI * t);
  return (
    <svg className={`hero-scene${day ? "" : " is-night"}`} viewBox="0 0 343 152" aria-hidden="true">
      {!day && (
        <g fill="var(--hero-ink)">
          <circle cx="205" cy="88" r="1" opacity="0.6" />
          <circle cx="286" cy="38" r="1.3" opacity="0.8" />
          <circle cx="308" cy="58" r="1" opacity="0.6" />
          <circle cx="326" cy="90" r="1.2" opacity="0.7" />
          <circle cx="152" cy="106" r="1" opacity="0.5" />
        </g>
      )}
      <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
        <circle r="26" className="scene-glow" />
        {day ? <circle r="11" fill="var(--peach)" /> : <path d="M3.5-10.5A11 11 0 1 0 10.5 3.5 8.7 8.7 0 0 1 3.5-10.5z" fill="var(--hero-ink)" />}
      </g>
      <path className="scene-far" d="M60 152C120 138 150 112 200 116s70 22 143-4v40z" />
      <g transform="translate(252 97)">
        <path d="M24 5.5V-1h4.5v10z" fill="var(--hero-muted)" />
        <path d="M0 14 17 0l17 14v22H0z" fill="var(--hero-ink)" />
        <path d="M-2.5 15.5 17-.5l19.5 16" fill="none" stroke="var(--hero-muted)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <rect className="scene-window" x="5.5" y="18" width="8" height="8" rx="1.5" />
        <path className="scene-window" d="M19.5 36V24a4 4 0 0 1 8 0v12z" />
      </g>
      <path className="scene-near" d="M0 152c70-4 110-22 178-22s110 8 165-2v24z" />
    </svg>
  );
}
