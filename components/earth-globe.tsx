export function EarthGlobe() {
  return (
    <div className="earth-globe" aria-hidden="true">
      <svg viewBox="0 0 620 620" role="presentation">
        <defs>
          <radialGradient id="earth-ocean" cx="34%" cy="29%" r="75%">
            <stop offset="0" stopColor="#68e3bb" stopOpacity=".84" />
            <stop offset=".28" stopColor="#238c79" stopOpacity=".96" />
            <stop offset=".66" stopColor="#0b574b" />
            <stop offset="1" stopColor="#03231f" />
          </radialGradient>
          <linearGradient id="earth-land" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#d3e98d" stopOpacity=".94" />
            <stop offset=".43" stopColor="#70bf75" stopOpacity=".9" />
            <stop offset="1" stopColor="#327b56" stopOpacity=".82" />
          </linearGradient>
          <radialGradient id="earth-shade" cx="27%" cy="26%" r="78%">
            <stop offset=".45" stopColor="#001a16" stopOpacity="0" />
            <stop offset=".8" stopColor="#001a16" stopOpacity=".04" />
            <stop offset="1" stopColor="#00120e" stopOpacity=".78" />
          </radialGradient>
          <clipPath id="earth-clip">
            <circle cx="310" cy="310" r="275" />
          </clipPath>
          <filter id="earth-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <circle cx="310" cy="310" r="283" fill="#3ee9c2" opacity=".11" filter="url(#earth-glow)" />
        <g clipPath="url(#earth-clip)">
          <circle cx="310" cy="310" r="275" fill="url(#earth-ocean)" />

          <g fill="url(#earth-land)" stroke="#d8f0a0" strokeOpacity=".55" strokeWidth="1.4">
            <path d="m97 128 28-26 36-8 21-19 39 6 19 16 33 4 12 20-12 17-24 5-17 28-26 11-12 29-23 12-10 28-21 10-12-23-20-8-6-30-23-11-12-30-21-13-1-18z" />
            <path d="m210 262 22 4 16 17 19 8 6 24-11 24-2 25-18 25-3 29-18 30-17-9-2-28-13-21 1-28-13-25 4-32 17-17 4-26z" />
            <path d="m304 130 23-18 32 2 16 14 31-6 35 17 27-2 18 21-14 18-31 3-19 18-34-7-18 15-33-6-25 13-22-11-28 3-14-18 12-18 28-10 16-16z" />
            <path d="m386 229 24-12 29 7 20 22 4 29-13 23-6 28-18 21-7 35-18 18-17-23-13-18-2-30-19-20 9-29-7-21 17-20z" />
            <path d="m472 345 27-6 19 15-3 23-20 19-25-5-13-19z" />
            <path d="m263 92 14-14 22 2 11 14-12 13-22-1z" />
            <path d="m115 244 13-9 17 11 8 19-14 11-20-9z" />
            <path d="m480 181 21-8 17 12-5 19-19 6-16-12z" />
          </g>

          <g fill="none" stroke="#a4f0d1" strokeOpacity=".22">
            <ellipse cx="310" cy="310" rx="82" ry="275" />
            <ellipse cx="310" cy="310" rx="172" ry="275" />
            <path d="M35 310h550M51 224h518M51 396h518" />
            <path d="M77 150c136 93 330 93 466 0M77 470c136-93 330-93 466 0" />
            <path d="M92 105c127 55 309 55 436 0M92 515c127-55 309-55 436 0" />
          </g>

          <g fill="#fff9c2" filter="url(#earth-glow)">
            <circle cx="119" cy="173" r="2.5" />
            <circle cx="236" cy="93" r="2" />
            <circle cx="402" cy="146" r="2.2" />
            <circle cx="478" cy="266" r="2.6" />
            <circle cx="331" cy="420" r="2" />
            <circle cx="180" cy="354" r="2.2" />
          </g>
          <circle cx="310" cy="310" r="275" fill="url(#earth-shade)" />
        </g>

        <circle cx="310" cy="310" r="277" fill="none" stroke="#a8ffe0" strokeOpacity=".65" strokeWidth="2" />
        <circle cx="310" cy="310" r="285" fill="none" stroke="#36e8b3" strokeOpacity=".27" strokeWidth="1.5" />
        <path
          d="M54 221C131 88 284 17 426 61c79 24 135 79 166 151"
          fill="none"
          stroke="#a2e69d"
          strokeOpacity=".65"
          strokeWidth="2"
        />
        <path
          d="M22 332C118 461 277 524 430 481c72-20 133-66 174-127"
          fill="none"
          stroke="#f1da6a"
          strokeOpacity=".52"
          strokeWidth="2"
        />
        <circle cx="54" cy="221" r="4" fill="#fff6a9" filter="url(#earth-glow)" />
        <circle cx="592" cy="212" r="4" fill="#fff6a9" filter="url(#earth-glow)" />
        <circle cx="430" cy="481" r="3.5" fill="#fff6a9" filter="url(#earth-glow)" />
      </svg>
    </div>
  );
}
