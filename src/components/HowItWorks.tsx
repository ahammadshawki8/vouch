import { useEffect, useRef, useState } from "react";
import { Sticker, TapeTick } from "./Brand";
import { CheckIcon, CrossIcon, HandIcon } from "./Icons";

/** Adds "in" once the element scrolls into view, so each scene plays once, when you get to it. */
function useInView<T extends HTMLElement>(threshold = 0.35) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return { ref, inView };
}

function d(i: number) {
  return { "--d": i } as React.CSSProperties;
}

/* ---------- Scene 1: the chat ---------- */

function ReadTicks() {
  return (
    <svg width="16" height="10" viewBox="0 0 16 10" aria-hidden="true" className="read">
      <path d="M1 5l3 3 6-7M6 8l1 1 7-8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function Wave() {
  const bars = [4, 9, 14, 7, 11, 16, 10, 6, 13, 8, 15, 9, 5, 11, 7, 12, 6, 9, 4, 8];
  return (
    <span className="wave" aria-hidden="true">
      {bars.map((h, i) => (
        <i key={i} style={{ height: h }} />
      ))}
    </span>
  );
}

function ChatScene() {
  return (
    <div className="phone">
      <div className="phone-notch" aria-hidden="true" />
      <div className="chat-head">
        <span className="avatar">N</span>
        <span>
          <b>Nadia K.</b>
          <small>online</small>
        </span>
      </div>
      <div className="chat-body">
        <span className="day">Today</span>
        <div className="msg in" style={d(0)}>
          hi! is the marble mug still available?<time>21:04</time>
        </div>
        <div className="msg out photo" style={d(1)}>
          <span className="swatches" aria-hidden="true">
            <i style={{ backgroundImage: "url(/demo/white-mug.jpg)" }} />
            <i style={{ backgroundImage: "url(/demo/pink-marble-mug.jpg)" }} />
          </span>
          yes! white with a blue flower, or pink marble
          <time>
            21:05 <ReadTicks />
          </time>
        </div>
        <div className="msg in" style={d(2)}>
          one <span className="was">white mug</span>, two spoons and a coffee sachet please
          <time>21:06</time>
        </div>
        <div className="msg in voice" style={d(3)}>
          <span className="play" aria-hidden="true" />
          <Wave />
          <span className="len">0:07</span>
        </div>
        <div className="msg in change" style={d(4)}>
          wait, mug ta pink marble ta dien, white na
          <span className="translate">make it the pink marble mug, not the white one</span>
          <time>21:09</time>
          <span className="msg-sticker">
            <Sticker tilt={-8} tone="signal">
              Change spotted
            </Sticker>
          </span>
        </div>
        <div className="msg in" style={d(5)}>
          its a gift, add a thank-you card. nothing else in the box please<time>21:10</time>
        </div>
      </div>
      <div className="chat-input" aria-hidden="true">
        <span>Message</span>
      </div>
    </div>
  );
}

/** The checks Gemini compiled from this chat, as the demo order produces them. */
const CHECKS: { mark: "yes" | "no" | "hand"; label: string; kind: string }[] = [
  { mark: "yes", label: "Pink marble mug", kind: "right variant" },
  { mark: "no", label: "No white mug", kind: "must not be in the box" },
  { mark: "yes", label: "Two spoons", kind: "exactly 2" },
  { mark: "yes", label: "Coffee sachet", kind: "in the box" },
  { mark: "hand", label: "Thank-you card", kind: "you confirm by hand" },
  { mark: "no", label: "Nothing else", kind: "nothing extra in the box" },
];

function CompiledCard() {
  return (
    <div className="compiled">
      <div className="compiled-head">
        <span className="oracle cloud">Gemini, in the cloud</span>
        <b>{CHECKS.length} checks</b>
      </div>
      <ul>
        {CHECKS.map((r, i) => (
          <li key={r.label} style={d(i)}>
            <span className={`cm ${r.mark}`} aria-hidden="true">
              {r.mark === "yes" ? <CheckIcon size={14} /> : r.mark === "no" ? <CrossIcon size={13} /> : <HandIcon size={14} />}
            </span>
            <span>
              <b>{r.label}</b>
              <small>{r.kind}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- Scene 2: the box under the camera ---------- */

/** The real demo parcel, packed right: the same photo the pack station checks. */
const PARCEL = "/demo/right.jpg";

function BoxScene() {
  return (
    <div className="scan">
      <div className="scan-view">
        <img className="box-art" src={PARCEL} alt="" loading="lazy" />
        <span className="scanline" aria-hidden="true" />
        <span className="det" style={{ left: "62%", top: "15%", width: "36%", height: "44%", ...d(0) }}>
          <em>pink marble mug, yes</em>
        </span>
        <span className="det" style={{ left: "34%", top: "8%", width: "25%", height: "68%", ...d(1) }}>
          <em>spoons, 2</em>
        </span>
        <span className="det" style={{ left: "7%", top: "31%", width: "29%", height: "32%", ...d(2) }}>
          <em>coffee sachet, yes</em>
        </span>
        <span className="scan-chip">
          <span className="lamp" /> On device, about 2 s
        </span>
        <span className="scan-chip offline">Wi-Fi off</span>
      </div>
      <ul className="scan-list">
        {["Pink marble mug", "Coffee sachet"].map((l, i) => (
          <li key={l} style={d(i)}>
            <span className="sm" aria-hidden="true">
              <CheckIcon size={13} />
            </span>
            {l}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- Scene 3: the customer's phone ---------- */

function ReceiptScene() {
  return (
    <div className="proof">
      <div className="notif">
        <span className="notif-icon">
          <TapeTick size={22} />
        </span>
        <span>
          <b>Your parcel from Clay and Kiln</b>
          <small>Packed exactly as you asked. See the proof.</small>
        </span>
        <time>now</time>
      </div>
      <div className="phone receipt-phone">
        <div className="phone-notch" aria-hidden="true" />
        <div className="rp-body">
          <span className="rp-brand">
            <TapeTick size={16} /> vouch
          </span>
          <h4>Packed exactly as you asked.</h4>
          <div className="rp-photo">
            <img src={PARCEL} alt="" loading="lazy" />
            <span className="rp-tape">Vouched</span>
          </div>
          <ul>
            {CHECKS.map((c, i) => (
              <li key={c.label} style={d(i)}>
                <span className="sm" aria-hidden="true">
                  <CheckIcon size={11} />
                </span>
                {c.label}
              </li>
            ))}
          </ul>
          <span className="rp-btn">Something is not right</span>
        </div>
      </div>
    </div>
  );
}

/* ---------- The section ---------- */

const STEPS = [
  {
    n: "1",
    where: <span className="oracle cloud">Cloud, once per order</span>,
    title: "Read the chat once.",
    body: "Screenshots, voice notes, half-sentences in two languages. Gemini follows the whole conversation, catches the change in the middle, and writes the final order as checks, including what must not go in the box.",
    tags: ["Screenshots", "Voice notes", "Any language", "Changes and cancellations"],
    tone: "blush",
    scene: (
      <div className="chat-stage">
        <ChatScene />
        <CompiledCard />
      </div>
    ),
  },
  {
    n: "2",
    where: <span className="oracle device">On device, every frame</span>,
    title: "Check the box live.",
    body: "Point any webcam into the box. Gemini Nano answers small, pre-tested questions about each settled frame, right on your computer. It costs nothing per look and keeps working when the internet drops.",
    tags: ["Gemini Nano", "About 2 s a look", "Works offline", "Code decides pass or fail"],
    tone: "ink",
    scene: <BoxScene />,
  },
  {
    n: "3",
    where: <span className="oracle human">The customer</span>,
    title: "Send proof, not promises.",
    body: "When every check passes, the parcel is sealed and the customer gets a link: the sealed photo and every check. If something is not as they asked, they can say so before it ships.",
    tags: ["Sealed photo", "Every check listed", "No chat or personal data", "Flag before delivery"],
    tone: "kraft",
    scene: <ReceiptScene />,
  },
];

export function HowItWorks() {
  return (
    <div className="how">
      {STEPS.map((s, i) => (
        <HowRow key={s.n} step={s} flip={i % 2 === 1} />
      ))}
    </div>
  );
}

function HowRow({ step, flip }: { step: (typeof STEPS)[number]; flip: boolean }) {
  const { ref, inView } = useInView<HTMLElement>(0.3);
  return (
    <article ref={ref} className={`how-row${flip ? " flip" : ""}${inView ? " in" : ""}`}>
      <div className={`how-stage ${step.tone}`}>{step.scene}</div>
      <div className="how-copy">
        <div className="how-meta">
          <span className="how-n">{step.n}</span>
          {step.where}
        </div>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
        <ul className="how-tags">
          {step.tags.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
    </article>
  );
}
