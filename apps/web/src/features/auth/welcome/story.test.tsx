import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Welcome } from '../Welcome';

const mocks = vi.hoisted(() => ({ session: null as unknown }));
vi.mock('@/api/session', () => ({ useSession: () => mocks.session }));
vi.mock('../signIn', () => ({ nextRoute: () => '/app' }));

function stubReducedMotion(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function renderWelcome() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <Welcome /> },
      { path: '*', element: <p>otra pantalla</p> },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const SCREENS = 5;
const dots = () => screen.getAllByRole('button', { name: /^Ir a la pantalla \d de 5$/ });
const current = () => dots().findIndex((d) => d.getAttribute('aria-current') === 'step') + 1;
const button = (name: string) => screen.getByRole('button', { name });
const track = () => screen.getByTestId('story-track');
const wait = (ms: number) => {
  // One step at a time: each screen schedules the next after React renders.
  for (let passed = 0; passed < ms; passed += 500) {
    act(() => {
      vi.advanceTimersByTime(500);
    });
  }
};

beforeEach(() => {
  mocks.session = null;
  stubReducedMotion(false);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('welcome story', () => {
  it('tells one idea per screen, in order, with the purpose in one line', () => {
    renderWelcome();
    expect(dots()).toHaveLength(SCREENS);
    const headings = screen
      .getAllByRole('heading')
      .filter((h) => h.dataset.slideTitle !== undefined)
      .map((h) => h.textContent);
    expect(headings).toEqual([
      'Vendes al crédito y toca esperar',
      'Tus facturas y socios en un solo lugar',
      'Tú decides: cobrar hoy o esperar',
      'Cómo se hace, en Stellar Testnet',
      'Empieza con Pronto',
    ]);
    const page = screen.getByRole('main').textContent ?? '';
    expect(page).toContain(
      'Buscamos que los pequeños proveedores puedan cobrar en mejores condiciones.',
    );
    expect(page).toContain('¿Cuánto puedo esperar?');
    expect(page).toMatch(/Prototipo en Testnet/);
    expect(page).toMatch(/Ejemplo/);
    expect(page).not.toMatch(
      /gratis|sin comisi|garantiz|rendimiento|usuarios|empresas ya|cumple (con )?la ley/i,
    );
    const steps = screen.getByRole('list', { name: 'En 3 pasos' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(3);
  });

  it('plays by itself every 5 seconds and stops at the last screen', () => {
    renderWelcome();
    expect(current()).toBe(1);
    wait(4_500);
    expect(current()).toBe(1);
    wait(500);
    expect(current()).toBe(2);
    wait(60_000);
    expect(current()).toBe(SCREENS);
    expect(screen.queryByRole('button', { name: /Pausar|Reanudar/ })).toBeNull();
    fireEvent.click(button('Ver de nuevo'));
    expect(current()).toBe(1);
    wait(5_000);
    expect(current()).toBe(2);
  });

  it('pauses and resumes with its button', () => {
    renderWelcome();
    fireEvent.click(button('Pausar'));
    wait(20_000);
    expect(current()).toBe(1);
    fireEvent.click(button('Reanudar'));
    wait(5_000);
    expect(current()).toBe(2);
  });

  it('moves with previous, next and the dots, and pauses', () => {
    renderWelcome();
    expect(button('Anterior')).toBeDisabled();
    fireEvent.click(button('Siguiente'));
    expect(current()).toBe(2);
    expect(button('Reanudar')).toBeInTheDocument();
    wait(20_000);
    expect(current()).toBe(2);
    fireEvent.click(button('Anterior'));
    expect(current()).toBe(1);
    fireEvent.click(dots()[3] as HTMLElement);
    expect(current()).toBe(4);
  });

  it('moves with the arrow keys, leaving browser shortcuts alone', () => {
    renderWelcome();
    fireEvent.keyDown(window, { key: 'ArrowRight', altKey: true });
    expect(current()).toBe(1);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(current()).toBe(2);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(current()).toBe(1);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(current()).toBe(1);
    expect(button('Reanudar')).toBeInTheDocument();
  });

  it('turns one wheel gesture into one screen', () => {
    renderWelcome();
    fireEvent.wheel(track(), { deltaY: 100 });
    wait(500);
    expect(current()).toBe(2);
    // A burst of inertia events counts once.
    for (let i = 0; i < 8; i += 1) {
      fireEvent.wheel(track(), { deltaY: 60 });
      act(() => {
        vi.advanceTimersByTime(50);
      });
    }
    expect(current()).toBe(3);
    wait(500);
    fireEvent.wheel(track(), { deltaY: -100 });
    expect(current()).toBe(2);
    wait(20_000);
    expect(current()).toBe(2);
  });

  it('follows a swipe and stays paused after a touch', () => {
    renderWelcome();
    Object.defineProperty(track(), 'clientWidth', { value: 400, configurable: true });
    fireEvent.pointerDown(track());
    track().scrollLeft = 800;
    fireEvent.scroll(track());
    expect(current()).toBe(3);
    wait(20_000);
    expect(current()).toBe(3);
  });

  it('scrolls the track to the chosen screen', () => {
    renderWelcome();
    const scrollTo = vi.fn();
    Object.defineProperty(track(), 'clientWidth', { value: 400, configurable: true });
    Object.defineProperty(track(), 'scrollTo', { value: scrollTo, configurable: true });
    fireEvent.click(button('Siguiente'));
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 400, behavior: 'smooth' });
    expect(track().className).toContain('snap-x');
  });

  it('can always skip to the last screen', () => {
    renderWelcome();
    fireEvent.click(button('Saltar'));
    expect(current()).toBe(SCREENS);
    expect(button('Saltar')).toBeInTheDocument();
    expect(button('Siguiente')).toBeDisabled();
  });

  it('ends with the two ways in and keeps one Entrar and one Cómo funciona', () => {
    renderWelcome();
    const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    expect(href('Ingresa a Pronto')).toBe('/entrar');
    expect(href('Probar la demo')).toBe('/demo');
    expect(href('Entrar')).toBe('/entrar');
    expect(href('Cómo funciona')).toBe('/como-funciona');
  });

  it('keeps the example ticket, counting when its screen shows', () => {
    renderWelcome();
    expect(screen.getByTestId('paid-figure')).toHaveTextContent(/1\s000,00/);
    wait(4_500);
    expect(screen.queryByText('Pagado')).toBeNull();
    fireEvent.click(button('Siguiente'));
    wait(4_000);
    expect(screen.getByTestId('paid-figure')).toHaveTextContent('985,00');
    expect(screen.getByText('Pagado')).toBeInTheDocument();
  });

  it('with reduced motion nothing moves and everything is on the page', () => {
    stubReducedMotion(true);
    renderWelcome();
    expect(screen.queryByRole('button', { name: /Pausar|Reanudar|Siguiente|Ir a la/ })).toBeNull();
    expect(screen.getByTestId('paid-figure')).toHaveTextContent('985,00');
    expect(screen.getByRole('link', { name: 'Ingresa a Pronto' })).toBeInTheDocument();
    expect(track().className).not.toMatch(/snap-x|overflow-x/);
    const scrollIntoView = vi.fn();
    const heading = screen.getByRole('heading', { name: 'Empieza con Pronto' });
    const last = heading.closest('section') as HTMLElement;
    last.scrollIntoView = scrollIntoView;
    fireEvent.click(button('Saltar'));
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
    wait(30_000);
    expect(screen.getByTestId('paid-figure')).toHaveTextContent('985,00');
  });

  it('sends a signed-in visitor to the app', () => {
    mocks.session = { company: {} };
    const router = renderWelcome();
    expect(router.state.location.pathname).toBe('/app');
  });
});
