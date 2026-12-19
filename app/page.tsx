import Link from 'next/link';

export default function Landing() {
  return (
    <div className="land">
      <header className="land-nav">
        <span className="wordmark">Pulse</span>
        <Link href="/app" className="jump">Open the app</Link>
      </header>

      <main>
        <section className="hero">
          <div className="headline">
            <p className="eyebrow">A small personal project</p>
            <h1>Your phone <span>can read</span> your pulse.</h1>
          </div>

          <figure className="signal hero-art" aria-hidden="true">
            <svg viewBox="0 0 720 320" fill="none">
              <path
                d="M-8 224 C22 247 52 267 70 267
                C96 267 92 44 124 44 C155 44 147 190 175 190
                C187 190 188 166 202 166 C231 166 266 280 312 280
                C340 280 340 24 370 24 C402 24 395 177 424 177
                C436 177 438 152 451 152 C482 152 513 269 561 269
                C589 269 584 52 616 52 C648 52 639 192 668 192
                C681 192 682 171 695 171 Q711 171 730 204"
              />
              <circle cx="124" cy="44" r="8" />
              <circle cx="370" cy="24" r="8" />
              <circle cx="616" cy="52" r="8" />
            </svg>
          </figure>

          <div className="intro">
            <p className="lede">
              No watch, no band, no account, nothing uploaded. You put a fingertip on the camera, the
              flash stays on, and Pulse counts the beats for thirty seconds. Everything else in the app
              is built around that one honest measurement.
            </p>

            <div className="hero-actions">
              <Link href="/app" className="btn">
                Open Pulse
              </Link>

              <a href="#how" className="jump down">
                How it works
              </a>
            </div>

            <p className="fineprint">
              Not a medical device. Nothing here diagnoses anything.
            </p>
          </div>
        </section>

        <section className="block" id="how">
          <h2>Three steps, thirty seconds</h2>

          <p className="sub">
            The camera in your pocket can see your heart beating. It is not a great sensor, but it is
            honest about what it sees.
          </p>

          <div className="steps">
            <article className="step">
              <svg viewBox="0 0 64 48" aria-hidden="true">
                <path d="M8 45V12a8 8 0 0 1 8-8h32a8 8 0 0 1 8 8v33" />
                <circle cx="23" cy="19" r="9" />
                <circle cx="23" cy="19" r="4" />
                <circle cx="43" cy="19" r="3" />
              </svg>

              <span className="n">Step one</span>
              <h3>Finger on the lens</h3>

              <p>
                The rear camera and the flash stay on. Your fingertip glows red because blood is moving
                through it with every beat.
              </p>
            </article>

            <article className="step">
              <svg viewBox="0 0 64 48" aria-hidden="true">
                <path
                  d="M1 36Q6 41 10 41C16 41 15 6 21 6S26 27 30 27
                  S33 23 36 23S44 40 50 40S55 9 62 9"
                />
              </svg>

              <span className="n">Step two</span>
              <h3>Thirty seconds of red</h3>

              <p>
                Pulse samples the red channel about thirty times a second, then strips out the slow
                drift from breathing and from your hand pressing harder.
              </p>
            </article>

            <article className="step">
              <svg viewBox="0 0 64 48" aria-hidden="true">
                <text x="0" y="36">62</text>
                <path d="m43 26 6 6 13-16" />
              </svg>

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
          <h2>The face scan</h2>

          <p className="sub">
            Same camera, other way round. The front lens watches your face for twenty seconds and the
            same arithmetic comes out: a pulse, the variation between beats, and how fast you are
            breathing.
          </p>

          <div className="tech">
            <div>
              <b>Pulse</b>
              <p>Colour changes in the skin, read from the green channel and cleaned of head movement.</p>
            </div>
            <div>
              <b>HRV and breathing</b>
              <p>Beat-to-beat variation as a rough recovery read, and the slow swell that carries each breath.</p>
            </div>
            <div>
              <b>Observations</b>
              <p>What the camera sees in this light, kept separate from the numbers and never turned into a diagnosis.</p>
            </div>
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
              <span>
                It doesn&rsquo;t diagnose anything and it can&rsquo;t tell you that you&rsquo;re healthy.
              </span>
            </div>

            <div className="dont">
              <strong>A camera reading is approximate</strong>
              <span>
                It is a rough camera estimate, and it has never been checked against a real medical
                device. A chest strap or a finger clip is accurate; this is not, and it does not
                replace one.
              </span>
            </div>

            <div className="dont">
              <strong>It counts beats, not rhythm</strong>
              <span>
                It cannot see an irregular heartbeat or anything else a doctor would look for.
              </span>
            </div>

            <div className="dont">
              <strong>Steps only count while the app is open</strong>
              <span>
                A browser can&rsquo;t watch the motion sensor in the background, even installed to your
                home screen. It counts while you have the page in front of you, and it says so.
              </span>
            </div>

            <div className="dont">
              <strong>Nothing leaves your phone</strong>
              <span>
                Readings, sleep, mood and steps are stored in this browser on this device. There is no
                account, no server, and nothing is uploaded or shared anywhere.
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
              <p>
                How far the red channel moves in a window. A pulse that fades usually shows up here first.
              </p>
            </div>

            <div>
              <b>Rate</b>
              <p>
                Beats found in the filtered signal, counted as the middle gap between them rather than an average.
              </p>
            </div>

            <div>
              <b>Quality</b>
              <p>
                How steady the beats were and how much of the signal was pulse rather than noise. Low quality means no number.
              </p>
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
              <p>
                Sleep, mood, a workout. Short enough that you might actually keep doing it.
              </p>
            </article>

            <article className="step">
              <span className="n">Trends</span>
              <h3>Days, not moments</h3>
              <p>
                Resting pulse and sleep over the last two weeks, with a plain read on whether they are drifting.
              </p>
            </article>

            <article className="step">
              <span className="n">Install</span>
              <h3>Lives on your home screen</h3>
              <p>
                Add it once and it opens like an app, camera and all. No store, no update nagging.
              </p>
            </article>
          </div>
        </section>

        <div className="hero-actions closing">
          <Link href="/app" className="btn">Open Pulse</Link>
        </div>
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
