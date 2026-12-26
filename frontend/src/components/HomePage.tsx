import React, { useEffect, useRef, useState } from 'react';
import { motion, useInView } from 'framer-motion';

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

// Sleek closed-eye line with matching control points so white clip stays locked to lids
const CLOSED_LID_TOP = 'M 12 55 Q 100 55 188 55';
const CLOSED_LID_BOTTOM = 'M 12 55 Q 100 55 188 55';
const CLOSED_CLIP = 'M 12 55 Q 100 55 188 55 Q 100 55 12 55 Z';

// Smooth wide open almond outline
const OPEN_LID_TOP = 'M 12 55 Q 100 4 188 55';
const OPEN_LID_BOTTOM = 'M 12 55 Q 100 106 188 55';
const OPEN_CLIP = 'M 12 55 Q 100 4 188 55 Q 100 106 12 55 Z';

// Left-facing minimalist human head & neck profile silhouette (220x240)
const HEAD_PROFILE_PATH =
  'M 92 224 L 92 184 C 78 184 62 180 58 170 C 54 163 60 158 61 153 C 56 149 56 145 62 142 C 55 137 56 132 63 128 C 54 125 42 122 44 114 C 46 104 58 88 60 78 C 60 54 78 24 120 22 C 162 20 184 52 184 94 C 184 126 170 154 152 172 C 146 180 144 196 146 224 Z';

// Modern minimalist detached-shoulder torso path centered around (0, 0)
const PERSON_SHOULDERS_PATH =
  'M -21 26 C -21 7, -12 -3, 0 -3 C 12 -3, 21 7, 21 26 Z';

interface CrowdPersonSpec {
  id: string;
  x: number;
  y: number;
  scale?: number;
  isFeatured?: boolean;
}

const CROWD_PEOPLE: CrowdPersonSpec[] = [
  { id: 'p-01', x: 215, y: 44, scale: 0.86 },
  { id: 'p-02', x: 270, y: 56, scale: 0.88 },
  { id: 'p-03', x: 160, y: 62, scale: 0.88 },
  { id: 'p-04', x: 215, y: 92, scale: 0.92 },
  { id: 'p-05', x: 270, y: 98, scale: 0.92 },
  { id: 'p-06', x: 112, y: 122, scale: 0.94 },
  { id: 'p-07', x: 164, y: 124, scale: 0.95 },
  { id: 'p-08', x: 268, y: 128, scale: 0.95 },
  { id: 'p-09', x: 320, y: 134, scale: 0.94 },
  { id: 'p-10', x: 215, y: 158, scale: 1.02, isFeatured: true },
  { id: 'p-11', x: 268, y: 170, scale: 0.98 },
  { id: 'p-12', x: 116, y: 172, scale: 0.97 },
  { id: 'p-13', x: 166, y: 174, scale: 0.98 },
  { id: 'p-14', x: 318, y: 178, scale: 0.97 },
  { id: 'p-15', x: 266, y: 214, scale: 1.0 },
  { id: 'p-16', x: 116, y: 216, scale: 1.0 },
  { id: 'p-17', x: 215, y: 218, scale: 1.0 },
  { id: 'p-18', x: 166, y: 220, scale: 1.0 },
];

const LID_OPEN_DURATION_SEC = 1.05;
const LID_EASE: [number, number, number, number] = [0.22, 0.85, 0.36, 1];
const PUPIL_DELAY_SEC = 0.85;
const PUPIL_DURATION_SEC = 3.6;
const TEXT_AFTER_CENTER_MS = (PUPIL_DELAY_SEC + PUPIL_DURATION_SEC + 0.5) * 1000;
const TEXT_REPEAT_MS = (LID_OPEN_DURATION_SEC + 0.5) * 1000;

export const HomePage: React.FC = () => {
  const containerRef = useRef<HTMLElement | null>(null);
  const scrollRootRef = useRef<HTMLDivElement | null>(null);
  const slide3Ref = useRef<HTMLElement | null>(null);
  const primaryBubbleRef = useRef<HTMLDivElement | null>(null);
  const trailingBubbleRef = useRef<HTMLDivElement | null>(null);
  const coreBubbleRef = useRef<HTMLDivElement | null>(null);

  const [isEyeOpen, setIsEyeOpen] = useState(false);
  const [hasPlayedFirstScan, setHasPlayedFirstScan] = useState(false);
  const [showVisionText, setShowVisionText] = useState(false);
  const [isHeadActivated, setIsHeadActivated] = useState(false);
  const isSlide3InView = useInView(slide3Ref, { root: scrollRootRef, amount: 0.45 });
  const [showCrowdStage, setShowCrowdStage] = useState(false);
  const [isCrowdActivated, setIsCrowdActivated] = useState(false);

  // Show the crowd stage 1 second after entering Screen 3
  useEffect(() => {
    if (!isSlide3InView) {
      setShowCrowdStage(false);
      setIsCrowdActivated(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setShowCrowdStage(true);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isSlide3InView]);

  // Reveal big text 0.5s after pupil is centered
  useEffect(() => {
    if (!isEyeOpen) {
      setShowVisionText(false);
      return;
    }
    const delayMs = hasPlayedFirstScan ? TEXT_REPEAT_MS : TEXT_AFTER_CENTER_MS;
    const timer = window.setTimeout(() => {
      setShowVisionText(true);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [isEyeOpen, hasPlayedFirstScan]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const target = { x: 0, y: 0 };
    const lastTarget = { x: 0, y: 0 };
    const anchor = { x: 0, y: 0 };

    const push = { x: 0, y: 0, vx: 0, vy: 0 };
    const smoothVel = { x: 0, y: 0 };

    let isVisible = false;
    let visibility = 0;
    let rafId = 0;
    const startTime = performance.now();

    const snapToPoint = (x: number, y: number) => {
      target.x = x;
      target.y = y;
      lastTarget.x = x;
      lastTarget.y = y;
      anchor.x = x;
      anchor.y = y;
      push.x = 0;
      push.y = 0;
      push.vx = 0;
      push.vy = 0;
      smoothVel.x = 0;
      smoothVel.y = 0;
    };

    const onPointerEnter = (e: PointerEvent) => {
      const box = container.getBoundingClientRect();
      snapToPoint(e.clientX - box.left, e.clientY - box.top);
      isVisible = true;
    };

    const onPointerMove = (e: PointerEvent) => {
      const box = container.getBoundingClientRect();
      const x = e.clientX - box.left;
      const y = e.clientY - box.top;
      if (!isVisible) {
        snapToPoint(x, y);
        isVisible = true;
      } else {
        target.x = x;
        target.y = y;
      }
    };

    const onPointerLeave = () => {
      isVisible = false;
    };

    const animate = (now: number) => {
      const elapsedSec = (now - startTime) * 0.001;
      const box = container.getBoundingClientRect();

      const targetVis = isVisible ? 1 : 0;
      visibility += (targetVis - visibility) * (isVisible ? 0.18 : 0.16);
      if (Math.abs(targetVis - visibility) < 0.005) visibility = targetVis;

      const dvx = clamp(target.x - lastTarget.x, -28, 28);
      const dvy = clamp(target.y - lastTarget.y, -28, 28);
      lastTarget.x = target.x;
      lastTarget.y = target.y;

      smoothVel.x += (dvx - smoothVel.x) * 0.22;
      smoothVel.y += (dvy - smoothVel.y) * 0.22;
      if (Math.abs(smoothVel.x) < 0.05 && dvx === 0) smoothVel.x = 0;
      if (Math.abs(smoothVel.y) < 0.05 && dvy === 0) smoothVel.y = 0;

      push.vx -= smoothVel.x * 0.14;
      push.vy -= smoothVel.y * 0.14;
      push.vx += -push.x * 0.12;
      push.vy += -push.y * 0.12;
      push.vx *= 0.72;
      push.vy *= 0.72;
      push.x = clamp(push.x + push.vx, -38, 38);
      push.y = clamp(push.y + push.vy, -38, 38);
      if (Math.abs(push.x) < 0.05 && Math.abs(push.vx) < 0.05 && smoothVel.x === 0) {
        push.x = 0;
        push.vx = 0;
      }
      if (Math.abs(push.y) < 0.05 && Math.abs(push.vy) < 0.05 && smoothVel.y === 0) {
        push.y = 0;
        push.vy = 0;
      }

      anchor.x += (target.x - anchor.x) * 0.14;
      anchor.y += (target.y - anchor.y) * 0.14;
      if (Math.abs(target.x - anchor.x) < 0.1) anchor.x = target.x;
      if (Math.abs(target.y - anchor.y) < 0.1) anchor.y = target.y;

      const pushMag = Math.hypot(push.x, push.y);
      const pushAngle = pushMag > 0.5 ? Math.atan2(push.y, push.x) : 0;
      const stretch = Math.min(0.08, pushMag * 0.0018);
      const scaleX = 1 + stretch;
      const scaleY = 1 - stretch * 0.5;

      const normX = box.width > 0 ? (anchor.x / box.width) * 32 : 0;
      const baseHue = (elapsedSec * 28 + normX) % 360;
      const hueMid = (baseHue + 58) % 360;
      const hueTrail = (baseHue + 135) % 360;
      const hueRim = (baseHue + 215) % 360;

      const entryScale = 0.72 + 0.28 * visibility;

      if (trailingBubbleRef.current) {
        const size = 340;
        const tx = anchor.x + push.x * 1.25 - size / 2;
        const ty = anchor.y + push.y * 1.25 - size / 2;
        trailingBubbleRef.current.style.opacity = String(visibility);
        trailingBubbleRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0) rotate(${pushAngle}rad) scale(${entryScale * scaleX}, ${entryScale * scaleY})`;
        trailingBubbleRef.current.style.background = `radial-gradient(circle at 50% 50%, hsla(${hueTrail}, 90%, 62%, 0.36) 0%, hsla(${hueRim}, 86%, 52%, 0.18) 44%, transparent 72%)`;
      }

      if (primaryBubbleRef.current) {
        const size = 220;
        const px = anchor.x + push.x - size / 2;
        const py = anchor.y + push.y - size / 2;
        primaryBubbleRef.current.style.opacity = String(visibility);
        primaryBubbleRef.current.style.transform = `translate3d(${px}px, ${py}px, 0) rotate(${pushAngle}rad) scale(${entryScale * scaleX}, ${entryScale * scaleY})`;
        primaryBubbleRef.current.style.background = `radial-gradient(circle at 50% 50%, hsla(${baseHue}, 96%, 72%, 0.68) 0%, hsla(${hueMid}, 90%, 58%, 0.42) 45%, hsla(${hueTrail}, 82%, 48%, 0.12) 70%, transparent 78%)`;
      }

      if (coreBubbleRef.current) {
        const size = 92;
        const cx = anchor.x + push.x * 0.65 - size / 2;
        const cy = anchor.y + push.y * 0.65 - size / 2;
        coreBubbleRef.current.style.opacity = String(visibility);
        coreBubbleRef.current.style.transform = `translate3d(${cx}px, ${cy}px, 0) rotate(${pushAngle}rad) scale(${entryScale * (1 + stretch * 0.6)}, ${entryScale * (1 - stretch * 0.35)})`;
        coreBubbleRef.current.style.background = `radial-gradient(circle at 50% 50%, hsla(${baseHue}, 100%, 88%, 0.85) 0%, hsla(${hueMid}, 94%, 68%, 0.46) 52%, transparent 78%)`;
        coreBubbleRef.current.style.boxShadow = `0 0 38px 6px hsla(${baseHue}, 92%, 65%, 0.32), inset 0 0 16px hsla(${hueRim}, 100%, 86%, 0.35)`;
      }

      rafId = requestAnimationFrame(animate);
    };

    container.addEventListener('pointerenter', onPointerEnter, { passive: true });
    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave, { passive: true });
    window.addEventListener('blur', onPointerLeave);
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener('pointerenter', onPointerEnter);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('blur', onPointerLeave);
    };
  }, []);

  return (
    <main
      ref={containerRef}
      style={{ fontFamily: "'Anton', 'Barlow', sans-serif" }}
      className="relative flex-1 overflow-hidden bg-white dark:bg-black"
    >
      {/* Subtle laboratory dot matrix behind the radiant bubble */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.06] dark:opacity-[0.14]"
        style={{
          backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Ambient trailing nebula bubble */}
      <div
        ref={trailingBubbleRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none absolute top-0 left-0 h-[340px] w-[340px] rounded-full blur-3xl will-change-transform mix-blend-multiply dark:mix-blend-screen"
      />

      {/* Primary cursor-reactive radiant bubble */}
      <div
        ref={primaryBubbleRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none absolute top-0 left-0 h-[220px] w-[220px] rounded-full blur-2xl will-change-transform mix-blend-multiply dark:mix-blend-screen"
      />

      {/* Luminous elastic core bubble */}
      <div
        ref={coreBubbleRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none absolute top-0 left-0 h-[92px] w-[92px] rounded-full blur-md will-change-transform mix-blend-multiply dark:mix-blend-screen"
      />

      {/* User-Controlled Vertical Scroll Container */}
      <div
        ref={scrollRootRef}
        className="relative z-10 h-full w-full snap-y snap-mandatory overflow-y-auto scroll-smooth"
      >
        {/* SCREEN 1: Left Outline Eye + Vision Prompt */}
        <section className="flex h-full w-full snap-start items-center justify-start px-5 sm:px-16 md:px-24">
          <div className="flex w-full flex-col items-start gap-6 md:flex-row md:items-center md:gap-14">
            <div
              onPointerEnter={() => setIsEyeOpen(true)}
              onPointerLeave={() => {
                setIsEyeOpen(false);
                setHasPlayedFirstScan(true);
              }}
              onClick={() => {
                setIsEyeOpen((prev) => !prev);
                setHasPlayedFirstScan(true);
              }}
              role="img"
              aria-label={isEyeOpen ? 'Open eye outline' : 'Closed eye outline — hover or tap to open'}
              className="group relative flex h-36 w-56 shrink-0 cursor-pointer items-center justify-center sm:h-48 sm:w-80"
            >
              <svg
                viewBox="0 0 200 110"
                className="h-full w-full overflow-visible text-black dark:text-white"
              >
                <defs>
                  <clipPath id="codelenzs-eye-outline-clip">
                    <motion.path
                      initial={false}
                      animate={{ d: isEyeOpen ? OPEN_CLIP : CLOSED_CLIP }}
                      transition={{ duration: LID_OPEN_DURATION_SEC, ease: LID_EASE }}
                    />
                  </clipPath>
                </defs>

                {/* White background inside/under the eye + black pupil when open */}
                <g clipPath="url(#codelenzs-eye-outline-clip)">
                  <rect x="0" y="0" width="200" height="110" fill="#ffffff" />
                  <motion.g
                    key={
                      isEyeOpen
                        ? hasPlayedFirstScan
                          ? 'eye-open-center'
                          : 'eye-open-scan'
                        : 'eye-closed-pupil'
                    }
                    initial={{ x: 0, opacity: 0 }}
                    animate={
                      isEyeOpen
                        ? hasPlayedFirstScan
                          ? { opacity: 1, x: 0 }
                          : { opacity: 1, x: [0, -50, -50, 50, 50, 0] }
                        : { opacity: 0, x: 0 }
                    }
                    transition={{
                      opacity: { delay: isEyeOpen ? 0.15 : 0, duration: 0.45, ease: 'easeOut' },
                      x: hasPlayedFirstScan
                        ? { duration: 0.25 }
                        : {
                            delay: PUPIL_DELAY_SEC,
                            duration: PUPIL_DURATION_SEC,
                            times: [0, 0.22, 0.38, 0.64, 0.8, 1],
                            ease: 'easeInOut',
                          },
                    }}
                  >
                    <circle cx="100" cy="55" r="14" fill="#000000" />
                  </motion.g>
                </g>

                {/* Pure Outline Lines Only (Upper & Lower Eyelid) */}
                <motion.path
                  initial={false}
                  animate={{ d: isEyeOpen ? OPEN_LID_TOP : CLOSED_LID_TOP }}
                  transition={{ duration: LID_OPEN_DURATION_SEC, ease: LID_EASE }}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <motion.path
                  initial={false}
                  animate={{ d: isEyeOpen ? OPEN_LID_BOTTOM : CLOSED_LID_BOTTOM }}
                  transition={{ duration: LID_OPEN_DURATION_SEC, ease: LID_EASE }}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              </svg>
            </div>

            {/* Big Vision Text revealed 0.5s after pupil returns to center */}
            <motion.div
              initial={false}
              animate={{
                opacity: showVisionText ? 1 : 0,
                x: showVisionText ? 0 : -16,
              }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="pointer-events-none select-none"
            >
              <p className="text-3xl font-normal leading-tight tracking-wide text-black sm:text-6xl md:text-7xl dark:text-white">
                what&apos;s your vision with this project ?
              </p>
            </motion.div>
          </div>
        </section>

        {/* SCREEN 2: Face starts on right -> slides to left while rotating & filling white, then shows text on right */}
        <section className="flex h-full w-full snap-start items-center px-5 sm:px-16 md:px-24">
          <div className="relative flex min-h-[220px] w-full items-center justify-end sm:min-h-[300px]">
            {/* Moving Face Container: slides smoothly from right side to left side */}
            <motion.div
              onPointerEnter={() => setIsHeadActivated(true)}
              onClick={() => setIsHeadActivated(true)}
              role="img"
              aria-label={
                isHeadActivated
                  ? 'Human head filled white facing right on left side — For you to understand.'
                  : 'Human head outline facing left on right side — hover or tap to activate'
              }
              initial={false}
              animate={{
                left: isHeadActivated ? '0%' : '100%',
                x: isHeadActivated ? '0%' : '-100%',
                y: '-50%',
              }}
              transition={{
                duration: 1.5,
                ease: [0.16, 1, 0.3, 1],
              }}
              style={{ perspective: 900 }}
              className="absolute top-1/2 z-10 flex h-40 w-36 cursor-pointer items-center justify-center sm:h-64 sm:w-56 md:h-72 md:w-64"
            >
              <motion.svg
                viewBox="0 0 220 240"
                initial={false}
                animate={{
                  rotateY: isHeadActivated ? 180 : 0,
                  scale: isHeadActivated ? 1.04 : 1,
                }}
                transition={{
                  duration: 1.5,
                  ease: [0.16, 1, 0.3, 1],
                }}
                style={{
                  transformStyle: 'preserve-3d',
                  filter: isHeadActivated
                    ? 'drop-shadow(0 0 28px rgba(255,255,255,0.45))'
                    : 'drop-shadow(0 0 10px rgba(255,255,255,0.16))',
                }}
                className="h-full w-full overflow-visible"
              >
                <defs>
                  <clipPath id="codelenzs-head-clip">
                    <path d={HEAD_PROFILE_PATH} />
                  </clipPath>
                </defs>

                {/* Base black head interior */}
                <path d={HEAD_PROFILE_PATH} fill="#000000" />

                {/* White fill sweeping smoothly across the head */}
                <g clipPath="url(#codelenzs-head-clip)">
                  <motion.rect
                    x="0"
                    y="0"
                    height="240"
                    fill="#ffffff"
                    initial={false}
                    animate={{ width: isHeadActivated ? 220 : 0 }}
                    transition={{ duration: 1.5, ease: [0.16, 1, 0.3, 1] }}
                  />
                </g>

                {/* Crisp white head outline */}
                <path
                  d={HEAD_PROFILE_PATH}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="3"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </motion.svg>
            </motion.div>

            {/* Text shown on the right side of the screen after the face finishes transitioning */}
            <motion.div
              initial={false}
              animate={{
                opacity: isHeadActivated ? 1 : 0,
                x: isHeadActivated ? 0 : 18,
              }}
              transition={{
                duration: 0.45,
                delay: isHeadActivated ? 1.5 : 0,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="pointer-events-none ml-auto max-w-[58%] select-none text-right sm:max-w-none"
            >
              <p className="text-3xl font-normal leading-tight tracking-wide text-black sm:whitespace-nowrap sm:text-5xl md:text-6xl lg:text-7xl dark:text-white">
                For you to understand.
              </p>
            </motion.div>
          </div>
        </section>

        {/* SCREEN 3: Top text appears first -> 1s later crowd appears -> click 1s fades out top text, highlights learner glowing white & fades in "We want you to learn." */}
        <section
          ref={slide3Ref}
          className="flex h-full w-full snap-start flex-col items-center justify-center px-5 sm:px-16 md:px-24"
        >
          <div className="relative flex w-full max-w-4xl flex-col items-center justify-center gap-6 select-none sm:gap-7">
            {/* Top text fades out over 1 second on click */}
            <motion.p
              initial={false}
              animate={{
                opacity: isCrowdActivated ? 0 : 1,
                y: isCrowdActivated ? -12 : 0,
              }}
              transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-none text-center text-2xl font-normal leading-tight tracking-wide text-black sm:text-5xl md:text-6xl dark:text-white"
            >
              We don&apos;t want you to compete.
            </motion.p>

            {/* Sleek glass-stage container: appears 1s after entering the slide; click to activate */}
            <motion.div
              onClick={() => showCrowdStage && setIsCrowdActivated((prev) => !prev)}
              role="button"
              tabIndex={showCrowdStage ? 0 : -1}
              onKeyDown={(e) => {
                if (showCrowdStage && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  setIsCrowdActivated((prev) => !prev);
                }
              }}
              aria-label="Crowd illustration — click to highlight the learner"
              aria-pressed={isCrowdActivated}
              initial={false}
              animate={{
                opacity: showCrowdStage ? 1 : 0,
                y: showCrowdStage ? 0 : 18,
                scale: showCrowdStage ? 1 : 0.96,
                borderColor: isCrowdActivated
                  ? 'rgba(255, 255, 255, 0.24)'
                  : 'rgba(161, 161, 170, 0.22)',
                backgroundColor: isCrowdActivated
                  ? 'rgba(10, 10, 12, 0.72)'
                  : 'rgba(113, 113, 122, 0.14)',
              }}
              transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
              className={`relative flex h-64 w-full max-w-[490px] items-center justify-center overflow-hidden rounded-3xl border px-6 py-4 backdrop-blur-md focus:outline-none sm:h-72 ${
                showCrowdStage ? 'cursor-pointer pointer-events-auto' : 'pointer-events-none'
              }`}
            >
              {/* Soft ambient stage glow */}
              <motion.div
                aria-hidden="true"
                initial={false}
                animate={{
                  opacity: isCrowdActivated ? 1 : 0.25,
                  scale: isCrowdActivated ? 1.15 : 0.9,
                }}
                transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 58%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.05) 38%, transparent 72%)',
                }}
              />

              <svg
                viewBox="0 0 430 260"
                className="relative z-10 h-full w-full overflow-visible"
              >
                <defs>
                  {/* Idle uniform grey gradient */}
                  <linearGradient id="codelenzs-crowd-grey" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#a1a1aa" />
                    <stop offset="100%" stopColor="#52525b" />
                  </linearGradient>

                  {/* Dimmed background silhouette gradient */}
                  <linearGradient id="codelenzs-crowd-dim" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2e2e33" />
                    <stop offset="100%" stopColor="#121215" />
                  </linearGradient>

                  {/* Luminous white learner gradient */}
                  <linearGradient id="codelenzs-learner-white" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="100%" stopColor="#d4d4d8" />
                  </linearGradient>

                  <radialGradient id="codelenzs-learner-halo" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="rgba(255,255,255,0.75)" />
                    <stop offset="45%" stopColor="rgba(255,255,255,0.22)" />
                    <stop offset="100%" stopColor="rgba(255,255,255,0)" />
                  </radialGradient>
                </defs>

                {/* Subtle concentric spotlight rings */}
                <motion.circle
                  cx={215}
                  cy={154}
                  r={92}
                  fill="none"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="1"
                  initial={false}
                  animate={{
                    opacity: isCrowdActivated ? 0.45 : 0.08,
                    scale: isCrowdActivated ? 1.06 : 0.85,
                  }}
                  style={{ transformOrigin: '215px 154px' }}
                  transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
                />
                <motion.circle
                  cx={215}
                  cy={154}
                  r={56}
                  fill="none"
                  stroke="rgba(255,255,255,0.38)"
                  strokeWidth="1.2"
                  initial={false}
                  animate={{
                    opacity: isCrowdActivated ? 0.7 : 0,
                    scale: isCrowdActivated ? 1.12 : 0.7,
                  }}
                  style={{ transformOrigin: '215px 154px' }}
                  transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
                />

                {/* Radial glow halo behind center learner */}
                <motion.circle
                  cx={215}
                  cy={154}
                  r={86}
                  fill="url(#codelenzs-learner-halo)"
                  initial={false}
                  animate={{
                    opacity: isCrowdActivated ? 1 : 0,
                    scale: isCrowdActivated ? 1.14 : 0.68,
                  }}
                  style={{ transformOrigin: '215px 154px' }}
                  transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
                />

                {/* Surrounding crowd figures */}
                {CROWD_PEOPLE.filter((p) => !p.isFeatured).map((person) => (
                  <g
                    key={person.id}
                    transform={`translate(${person.x}, ${person.y}) scale(${person.scale ?? 1})`}
                  >
                    <motion.g
                      initial={false}
                      animate={{
                        opacity: isCrowdActivated ? 0.22 : 0.9,
                        scale: isCrowdActivated ? 0.94 : 1,
                      }}
                      style={{ transformOrigin: '0px 0px' }}
                      transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
                    >
                      <motion.circle
                        cx={0}
                        cy={-16}
                        r={9.5}
                        initial={false}
                        animate={{
                          fill: isCrowdActivated ? '#1f1f24' : '#71717a',
                          stroke: isCrowdActivated ? '#121216' : '#a1a1aa',
                        }}
                        transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
                        strokeWidth="1.2"
                      />
                      <motion.path
                        d={PERSON_SHOULDERS_PATH}
                        initial={false}
                        animate={{
                          fill: isCrowdActivated ? '#1f1f24' : '#71717a',
                          stroke: isCrowdActivated ? '#121216' : '#a1a1aa',
                        }}
                        transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
                        strokeWidth="1.2"
                        strokeLinejoin="round"
                      />
                    </motion.g>
                  </g>
                ))}

                {/* Featured middle person */}
                {CROWD_PEOPLE.filter((p) => p.isFeatured).map((person) => (
                  <g
                    key={person.id}
                    transform={`translate(${person.x}, ${person.y}) scale(${person.scale ?? 1})`}
                  >
                    <motion.g
                      initial={false}
                      animate={{
                        scale: isCrowdActivated ? 1.14 : 1,
                        y: isCrowdActivated ? -5 : 0,
                      }}
                      style={{
                        transformOrigin: '0px 0px',
                        filter: isCrowdActivated
                          ? 'drop-shadow(0 0 28px rgba(255,255,255,0.95))'
                          : 'drop-shadow(0 2px 6px rgba(0,0,0,0.45))',
                        transition: 'filter 1s cubic-bezier(0.16, 1, 0.3, 1)',
                      }}
                      transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
                    >
                      <motion.circle
                        cx={0}
                        cy={-16}
                        r={9.5}
                        initial={false}
                        animate={{
                          fill: isCrowdActivated ? '#ffffff' : '#71717a',
                          stroke: isCrowdActivated ? '#ffffff' : '#a1a1aa',
                        }}
                        transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
                        strokeWidth="1.4"
                      />
                      <motion.path
                        d={PERSON_SHOULDERS_PATH}
                        initial={false}
                        animate={{
                          fill: isCrowdActivated ? '#ffffff' : '#71717a',
                          stroke: isCrowdActivated ? '#ffffff' : '#a1a1aa',
                        }}
                        transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                      />
                    </motion.g>
                  </g>
                ))}
              </svg>
            </motion.div>

            {/* Bottom text fades in over 1 second after hovering */}
            <motion.div
              initial={false}
              animate={{
                opacity: isCrowdActivated ? 1 : 0,
                y: isCrowdActivated ? 0 : 16,
              }}
              transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-none"
            >
              <p className="text-center text-2xl font-normal leading-tight tracking-wide text-black sm:text-5xl md:text-6xl dark:text-white">
                We want you to learn.
              </p>
            </motion.div>
          </div>
        </section>
      </div>
    </main>
  );
};
