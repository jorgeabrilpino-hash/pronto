import type { Invoice } from '@pronto/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OfferTerms } from '@/features/invoices/OfferTerms';
import { WaitPage } from './WaitPage';

function renderPage(element: ReactElement = <WaitPage />) {
  const router = createMemoryRouter([{ path: '*', element }]);
  return render(<RouterProvider router={router} />);
}

const result = () => screen.getByRole('region', { name: 'Resultado' });
const text = (el: HTMLElement) => (el.textContent ?? '').replace(/\s/g, ' ');
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function addMovement(date: string, amount: string, label: string, kind = 'Gasto') {
  type('Fecha', date);
  type('Monto', amount);
  type('Descripción', label);
  await userEvent.click(screen.getByRole('radio', { name: kind }));
  await userEvent.click(screen.getByRole('button', { name: 'Agregar movimiento' }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 29, 12));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('how long can I wait', () => {
  it('asks for the two figures first and says what the estimate is not', () => {
    renderPage();
    expect(result()).toHaveTextContent('Escribe tu efectivo de hoy y tu reserva mínima');
    const page = text(screen.getByRole('main'));
    expect(page).toMatch(/Es una estimación con los datos que declaraste/);
    expect(page).toMatch(/No predice si tu cliente pagará/);
    expect(page).toMatch(/no amplía ningún plazo legal de pago/);
    expect(page).toMatch(/solo en este dispositivo/);
  });

  it('dates the wait, shows the first drop and the 30 % scenario', async () => {
    renderPage();
    type('Efectivo hoy', '1000');
    type('Reserva mínima', '300');
    expect(result()).toHaveTextContent('no baja de tu reserva en los próximos 120 días');
    await addMovement('2026-12-01', '1000', 'Cobro cliente', 'Ingreso');
    await addMovement('2026-12-15', '1650,50', 'Planilla');
    expect(text(result())).toContain(
      'Según los datos que escribiste, tu saldo no baja de tu reserva en los próximos 120 días.',
    );
    const lower = screen.getByRole('region', { name: 'Si tus ingresos fueran 30 % menores' });
    expect(text(lower)).toContain(
      'Según los datos que escribiste, podrías esperar hasta el 14 dic 2026.',
    );
    expect(text(lower)).toContain('El 15 dic 2026 bajaría de tu reserva: faltarían 250,50.');
  });

  it('says when today is already below the reserve', () => {
    renderPage();
    type('Efectivo hoy', '100');
    type('Reserva mínima', '300');
    expect(text(result())).toContain('hoy ya estás por debajo de tu reserva: faltan 200,00');
  });

  it('explains invalid input in short messages and shows no result', async () => {
    renderPage();
    type('Efectivo hoy', '1,000');
    type('Reserva mínima', '-5');
    expect(screen.getAllByText(/sin separador de miles/)).toHaveLength(2);
    expect(result()).not.toHaveTextContent('Según los datos');

    await userEvent.click(screen.getByRole('button', { name: 'Agregar movimiento' }));
    expect(screen.getByText('Elige una fecha.')).toBeInTheDocument();
    expect(screen.getByText('Escribe un monto mayor que 0.')).toBeInTheDocument();
    expect(screen.getByText('Escribe una descripción corta.')).toBeInTheDocument();

    await addMovement('2026-11-28', '10', 'Ayer');
    expect(screen.getByText('La fecha no puede ser anterior a hoy.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Movimientos esperados' })).toBeNull();
  });

  it('adds and removes movements and keeps them after leaving', async () => {
    const view = renderPage();
    type('Efectivo hoy', '500');
    type('Reserva mínima', '0');
    await addMovement('2026-12-02', '600', 'Insumos');
    const list = () => screen.getByRole('list', { name: 'Movimientos esperados' });
    expect(within(list()).getAllByRole('listitem')).toHaveLength(1);
    view.unmount();

    renderPage();
    expect(screen.getByLabelText('Efectivo hoy')).toHaveValue('500');
    expect(result()).toHaveTextContent('podrías esperar hasta el 1 dic 2026');
    await userEvent.click(screen.getByRole('button', { name: 'Quitar Insumos' }));
    expect(result()).toHaveTextContent('no baja de tu reserva');
  });

  it('erases everything from this device', async () => {
    renderPage();
    type('Efectivo hoy', '500');
    expect(localStorage.length).toBe(1);
    await userEvent.click(screen.getByRole('button', { name: 'Borrar mis datos' }));
    expect(screen.getByLabelText('Efectivo hoy')).toHaveValue('');
    expect(localStorage.length).toBe(0);
  });

  it('keeps working and says so when the device cannot save', () => {
    const broken = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    vi.stubGlobal('localStorage', { getItem: broken, setItem: broken, removeItem: broken });
    renderPage();
    type('Efectivo hoy', '500');
    type('Reserva mínima', '100');
    expect(result()).toHaveTextContent('no baja de tu reserva');
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo guardar en este dispositivo');
    expect(screen.getByRole('button', { name: 'Borrar mis datos' })).toBeEnabled();
  });

  it('never calls the network', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    renderPage();
    type('Efectivo hoy', '500');
    type('Reserva mínima', '100');
    await addMovement('2026-12-02', '600', 'Insumos');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("is linked from the supplier's decision card", () => {
    const invoice = {
      series: 'F001',
      number: '123',
      dueDate: '2026-12-29',
      faceAmount: '1000',
      offer: {
        netAmount: '985',
        discountAmount: '15',
        discountBps: 150,
        expiresAt: '2026-12-06T00:00:00Z',
      },
    } as unknown as Invoice;
    renderPage(<OfferTerms inv={invoice} />);
    expect(screen.getByRole('link', { name: '¿Cuánto puedo esperar?' })).toHaveAttribute(
      'href',
      '/esperar',
    );
  });
});
