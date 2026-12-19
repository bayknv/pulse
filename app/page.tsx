import Link from 'next/link';

export default function Landing() {
  return (
    <div className="land">
      <header className="land-nav">
        <span className="wordmark">
          <span className="dot" aria-hidden="true" />
          Pulse
        </span>
        <Link href="/app" className="btn">
          Open the app
        </Link>
      </header>

      <main>
        <div className="hero-grid">
          <section className="hero">
            <p className="eyebrow">A small personal project</p>
            <h1>Your phone can read your pulse.</h1>
            <p className="lede">
              No watch, no band, no account. You put a fingertip on the camera, the flash stays on, and
              Pulse counts the beats for thirty seconds. Everything else in the app is built around that
              one honest measurement.
            </p>
            <div className="hero-actions">
              <Link href="/app" className="btn">
                Open Pulse
              </Link>
              <a href="#how" className="btn btn-ghost">
                How it works
              </a>
            </div>
            <p className="fineprint">Not a medical device. Nothing here diagnoses anything.</p>
          </section>

          <figure className="hero-art" aria-hidden="true">
            <PhoneArt />
          </figure>
        </div>

        <section className="block" id="how">
          <h2>Three steps, thirty seconds</h2>
          <p className="sub">
            The camera in your pocket can see your heart beating. It is not a great sensor, but it is
            honest about what it sees.
          </p>
          <div className="steps">
            <article className="step">
              <StepOne />
              <span className="n">Step one</span>
              <h3>Finger on the lens</h3>
              <p>
                The rear camera and the flash stay on. Your fingertip glows red because blood is moving
                through it with every beat.
              </p>
            </article>
            <article className="step">
              <StepTwo />
              <span className="n">Step two</span>
              <h3>Thirty seconds of red</h3>
              <p>
                Pulse samples the red channel about thirty times a second, then strips out the slow
                drift from breathing and from your hand pressing harder.
              </p>
            </article>
            <article className="step">
              <StepThree />
              <span className="n">Step three</span>
              <h3>A number, or an honest no</h3>
              <p>
                It finds the beats, reports beats per minute, and scores how clean the signal was. When
                the signal was bad it says so instead of inventing a number.
              </p>
            </article>
          </div>
        </section>

        <section className="block">
          <h2>What it doesn&rsquo;t do</h2>
          <p className="sub">
            The limits are part of the product, so they are written down here rather than buried in a
            footnote.
          </p>
          <div className="donts">
            <div className="dont">
              <strong>It is not a medical device</strong>
              <span>It doesn&rsquo;t diagnose anything and it can&rsquo;t tell you that you&rsquo;re healthy.</span>
            </div>
            <div className="dont">
              <strong>A camera reading is approximate</strong>
              <span>
                Expect it to land within a handful of beats of a real measurement, not to replace one.
                A chest strap or a finger clip is more accurate, and both cost money.
              </span>
            </div>
            <div className="dont">
              <strong>It counts beats, not rhythm</strong>
              <span>It cannot see an irregular heartbeat or anything else a doctor would look for.</span>
            </div>
            <div className="dont">
              <strong>Steps only count while the app is open</strong>
              <span>
                A browser can&rsquo;t watch the motion sensor in the background, even installed to your
                home screen. It counts while you have the page in front of you, and it says so.
              </span>
            </div>
            <div className="dont">
              <strong>No account, no sharing</strong>
              <span>
                Your readings sit in a database tied to this device. There is nothing to sign up for and
                nothing posted anywhere.
              </span>
            </div>
          </div>
        </section>

        <section className="block">
          <h2>What it reads</h2>
          <p className="sub">
            Blood under your skin changes colour slightly with every beat. The flash makes that visible
            to the camera; the rest is arithmetic.
          </p>
          <div className="tech">
            <div>
              <b>Level</b>
              <p>How far the red channel moves in a window. A pulse that fades usually shows up here first.</p>
            </div>
            <div>
              <b>Rate</b>
              <p>Beats found in the filtered signal, counted as the middle gap between them rather than an average.</p>
            </div>
            <div>
              <b>Quality</b>
              <p>How steady the beats were and how much of the signal was pulse rather than noise. Low quality means no number.</p>
            </div>
          </div>
        </section>

        <section className="block">
          <h2>The rest of it</h2>
          <p className="sub">
            Pulse also keeps the parts of a day that matter when you look back: how long you slept, how
            you felt, what you did, and how many steps the phone saw.
          </p>
          <div className="steps">
            <article className="step">
              <span className="n">Log</span>
              <h3>Four taps a day</h3>
              <p>Sleep, mood, a workout. Short enough that you might actually keep doing it.</p>
            </article>
            <article className="step">
              <span className="n">Trends</span>
              <h3>Days, not moments</h3>
              <p>Resting pulse and sleep over the last two weeks, with a plain read on whether they are drifting.</p>
            </article>
            <article className="step">
              <span className="n">Install</span>
              <h3>Lives on your home screen</h3>
              <p>Add it once and it opens like an app, camera and all. No store, no update nagging.</p>
            </article>
          </div>
        </section>

        <section className="block">
          <div className="hero-actions" style={{ marginTop: 0 }}>
            <Link href="/app" className="btn">
              Open Pulse
            </Link>
          </div>
        </section>
      </main>

      <footer className="land-footer">
        <p>
          Built by one person, for one person. Pulse is not a medical device and gives no medical
          advice.
        </p>
        <p>
          <a href="https://github.com/bayknv/pulse">Source on GitHub</a>
        </p>
      </footer>
    </div>
  );
}

function PhoneArt() {
  return (
    <svg viewBox="0 0 300 420" role="img" aria-label="A phone showing a pulse reading, with a fingertip on its camera">
      <defs>
        <radialGradient id="lensGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#c9564a" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#c9564a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="238" cy="58" r="54" fill="url(#lensGlow)" />
      <rect x="62" y="26" width="176" height="368" rx="30" fill="#fffefa" stroke="#1b1c18" strokeWidth="2.5" />
      <rect x="78" y="42" width="144" height="336" rx="18" fill="#faf8f2" stroke="#e2ded3" strokeWidth="1.5" />
      <text x="94" y="92" fontSize="12" letterSpacing="1.6" fill="#8b8f88" fontFamily="system-ui, sans-serif">
        PULSE
      </text>
      <text x="94" y="152" fontSize="52" fontWeight="600" fill="#1b1c18" fontFamily="system-ui, sans-serif" letterSpacing="-2">
        62
      </text>
      <text x="164" y="152" fontSize="13" fill="#8b8f88" fontFamily="system-ui, sans-serif">
        bpm
      </text>
      <path
        d="M94 196h18l9-24 12 48 10-34 8 16h18l7-12 9 26 9-18h22"
        fill="none"
        stroke="#a8453b"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="94" y="232" width="112" height="6" rx="3" fill="#e2ded3" />
      <rect x="94" y="232" width="84" height="6" rx="3" fill="#0e5f4a" />
      <text x="94" y="262" fontSize="11.5" fill="#5d615b" fontFamily="system-ui, sans-serif">
        Signal clean
      </text>
      <rect x="94" y="292" width="112" height="52" rx="12" fill="#fffefa" stroke="#e2ded3" />
      <text x="106" y="314" fontSize="10.5" fill="#8b8f88" fontFamily="system-ui, sans-serif">
        SLEEP
      </text>
      <text x="106" y="334" fontSize="16" fill="#1b1c18" fontFamily="system-ui, sans-serif" fontWeight="600">
        7.5 h
      </text>
      <circle cx="238" cy="58" r="17" fill="#1b1c18" opacity="0.9" />
      <circle cx="238" cy="58" r="9" fill="#c9564a" opacity="0.85" />
      <path
        d="M196 8c22-2 44 10 52 30 6 15 4 27 4 27"
        fill="none"
        stroke="#1b1c18"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.35"
      />
      <ellipse cx="240" cy="46" rx="30" ry="24" fill="#1b1c18" opacity="0.08" />
    </svg>
  );
}

function StepOne() {
  return (
    <svg viewBox="0 0 120 84" aria-hidden="true">
      <rect x="34" y="8" width="52" height="70" rx="10" fill="none" stroke="#1b1c18" strokeWidth="2" />
      <circle cx="60" cy="20" r="4.5" fill="#a8453b" />
      <ellipse cx="60" cy="26" rx="15" ry="12" fill="#a8453b" opacity="0.18" />
      <path d="M26 46c-4 6-4 12 0 16M94 46c4 6 4 12 0 16" stroke="#a8453b" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
function StepTwo() {
  return (
    <svg viewBox="0 0 120 84" aria-hidden="true">
      <path d="M4 52h12l7-22 9 40 8-30 6 18h12l6-14 8 22 7-14h20" fill="none" stroke="#a8453b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 30h112" stroke="#e2ded3" strokeWidth="1.4" strokeDasharray="4 4" />
    </svg>
  );
}
function StepThree() {
  return (
    <svg viewBox="0 0 120 84" aria-hidden="true">
      <text x="18" y="56" fontSize="34" fontWeight="600" fill="#1b1c18" fontFamily="system-ui, sans-serif" letterSpacing="-1">
        62
      </text>
      <path d="M66 48l14 14 26-30" fill="none" stroke="#0e5f4a" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M96 24l10 8" stroke="#e2ded3" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
