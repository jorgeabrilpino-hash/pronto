import { type ReactNode, useCallback, useEffect, useRef, useState, type WheelEvent } from 'react';
import { Link } from 'react-router';
import { Logo } from '@/components/Logo';
import { TestnetChip } from '@/components/Screen';
import { SLIDES } from './slides';
import { useReducedMotion } from './useReducedMotion';

const ADVANCE_MS = 5_000;
/** Wheel events closer than this belong to one gesture (trackpads keep sending inertia). */
const WHEEL_QUIET_MS = 250;
const LAST = SLIDES.length - 1;

const clamp = (index: number) => Math.max(0, Math.min(LAST, index));

/** True while a tall screen can still scroll that way: the wheel belongs to it. */
function canScroll(el: Element | undefined, down: boolean): boolean {
  if (!el || el.scrollHeight <= el.clientHeight + 1) return false;
  return down ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0;
}

function Control({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="hard min-h-11 flex-1 rounded-card border-2 border-ink bg-card px-3 text-[15px] font-semibold disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/**
 * One idea per screen. Native swipe through CSS scroll-snap; it also plays by itself until the
 * visitor interacts. With reduced motion it is a plain page: nothing moves, nothing is hidden.
 */
export function Story() {
  const reduced = useReducedMotion();
  const track = useRef<HTMLElement>(null);
  /** True only while the visitor moves the screens; our own scrolling never moves the dots. */
  const byHand = useRef(false);
  const lastWheel = useRef(0);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  /** Scrolls the track only, never the page. */
  const goTo = useCallback((target: number) => {
    const next = clamp(target);
    byHand.current = false;
    setIndex(next);
    const el = track.current;
    el?.scrollTo?.({ left: next * el.clientWidth, behavior: 'smooth' });
  }, []);

  /** The visitor asked for a screen: stop playing. */
  const show = useCallback(
    (target: number) => {
      setPaused(true);
      goTo(target);
    },
    [goTo],
  );

  useEffect(() => {
    if (reduced || paused || index >= LAST) return;
    const timer = setTimeout(() => goTo(index + 1), ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [reduced, paused, index, goTo]);

  useEffect(() => {
    if (reduced) return;
    function onKey(event: KeyboardEvent) {
      // Alt + arrow is the browser's back and forward.
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      show(index + step);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reduced, index, show]);

  function takeOver() {
    byHand.current = true;
    setPaused(true);
  }

  /** A mouse wheel only scrolls down: turn one gesture into one screen. */
  function onWheel(event: WheelEvent) {
    takeOver();
    const { deltaX, deltaY, ctrlKey } = event;
    // Sideways gestures scroll natively; Ctrl + wheel is zoom.
    if (ctrlKey || Math.abs(deltaX) >= Math.abs(deltaY)) return;
    const now = Date.now();
    const sameGesture = now - lastWheel.current < WHEEL_QUIET_MS;
    lastWheel.current = now;
    if (sameGesture || canScroll(track.current?.children[index], deltaY > 0)) return;
    goTo(index + Math.sign(deltaY));
  }

  /** After a swipe, the dots follow the screen being shown. */
  function followSwipe() {
    const el = track.current;
    if (!byHand.current || !el?.clientWidth) return;
    setIndex(clamp(Math.round(el.scrollLeft / el.clientWidth)));
  }

  function skip() {
    if (!reduced) {
      show(LAST);
      return;
    }
    const last = track.current?.children[LAST] as HTMLElement | undefined;
    last?.scrollIntoView?.({ behavior: 'auto', block: 'start' });
    last?.focus({ preventScroll: true });
  }

  const ended = index === LAST;

  return (
    <div
      className={`mx-auto flex w-full max-w-[480px] flex-col bg-paper sm:max-w-[560px] sm:border-x-2 sm:border-ink ${
        reduced ? 'min-h-dvh' : 'h-dvh'
      }`}
    >
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-2 bg-paper px-4 pt-4 pb-2">
        <Logo />
        <TestnetChip />
        <span className="ml-auto flex items-center">
          <Link
            to="/entrar"
            className="inline-flex min-h-11 items-center px-2 text-[15px] font-semibold underline underline-offset-4"
          >
            Entrar
          </Link>
          <button
            type="button"
            onClick={skip}
            className="min-h-11 px-2 text-[15px] font-medium text-muted"
          >
            Saltar
          </button>
        </span>
      </header>

      <main className="flex min-h-0 flex-1 flex-col">
        <section
          ref={track}
          aria-label="Qué es Pronto"
          data-testid="story-track"
          onPointerDown={reduced ? undefined : takeOver}
          onTouchStart={reduced ? undefined : takeOver}
          onFocus={reduced ? undefined : takeOver}
          onWheel={reduced ? undefined : onWheel}
          onScroll={reduced ? undefined : followSwipe}
          className={
            reduced
              ? 'flex flex-col'
              : 'no-scrollbar flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain'
          }
        >
          {SLIDES.map((slide, i) => {
            const Title = i === 0 ? 'h1' : 'h2';
            const id = `story-title-${i}`;
            return (
              <section
                key={slide.title}
                aria-labelledby={id}
                tabIndex={-1}
                data-active={!reduced && i === index ? 'true' : undefined}
                className={
                  reduced
                    ? 'flex scroll-mt-20 flex-col border-b-2 border-ink/20 px-4 py-6 last:border-b-0 sm:px-8'
                    : 'story-slide flex w-full shrink-0 snap-start snap-always flex-col overflow-y-auto px-4 py-4 sm:px-8'
                }
              >
                <div className="story-content my-auto flex flex-col gap-4">
                  <p className="label self-start rounded-full border-2 border-ink bg-card px-3 py-1">
                    {slide.tag}
                  </p>
                  <Title id={id} data-slide-title="" className="display text-[30px]">
                    {slide.title}
                  </Title>
                  {slide.body(reduced || i === index)}
                </div>
              </section>
            );
          })}
        </section>
      </main>

      {reduced ? null : (
        <nav
          aria-label="Recorrido"
          className="flex flex-col gap-2 px-4 pt-1 pb-[max(16px,env(safe-area-inset-bottom))] sm:px-8"
        >
          <div className="flex justify-center">
            {SLIDES.map((slide, i) => (
              <button
                key={slide.title}
                type="button"
                aria-label={`Ir a la pantalla ${i + 1} de ${SLIDES.length}`}
                aria-current={i === index ? 'step' : undefined}
                onClick={() => show(i)}
                className="flex size-11 items-center justify-center"
              >
                <span
                  className={`block h-3 rounded-full border-2 border-ink transition-[width] ${
                    i === index ? 'w-7 bg-ink' : 'w-3 bg-card'
                  }`}
                />
              </button>
            ))}
          </div>
          <div className="flex gap-3">
            <Control onClick={() => show(index - 1)} disabled={index === 0}>
              Anterior
            </Control>
            <Control
              onClick={() => {
                if (!ended) {
                  setPaused((p) => !p);
                  return;
                }
                setPaused(false);
                goTo(0);
              }}
            >
              {ended ? 'Ver de nuevo' : paused ? 'Reanudar' : 'Pausar'}
            </Control>
            <Control onClick={() => show(index + 1)} disabled={ended}>
              Siguiente
            </Control>
          </div>
        </nav>
      )}
    </div>
  );
}
