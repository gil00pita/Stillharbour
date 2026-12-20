import { act, fireEvent, render, screen, waitFor, within } from '../../test/render';
import { afterEach, expect, it, vi } from 'vitest';
import { ThemeSettings } from './components/ThemeSettings';

function option(name: string) {
  return within(screen.getByRole('radiogroup', { name: 'Theme' })).getByRole('radio', { name });
}

async function select(name: string) {
  fireEvent.click(option(name));
  const system = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  await waitFor(() => {
    expect(option(name)).toBeChecked();
    expect(document.documentElement).toHaveClass(name === 'System' ? system : name.toLowerCase());
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem('stillharbour-appearance');
});

it.each([false, true])(
  'follows OS changes, honours a fixed theme and resumes following System (dark=%s)',
  async (initialDark) => {
    let dark = initialDark;
    const listeners = new Set<NonNullable<Parameters<MediaQueryList['addListener']>[0]>>();
    const media: MediaQueryList = {
      get matches() {
        return dark;
      },
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addListener: (listener) => {
        if (listener) listeners.add(listener);
      },
      removeListener: (listener) => {
        if (listener) listeners.delete(listener);
      },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: () => false,
    };
    function changeSystem() {
      dark = !dark;
      act(() => {
        const event = Object.assign(new Event('change'), { matches: dark, media: media.media });
        for (const listener of [...listeners]) listener.call(media, event);
      });
    }
    vi.spyOn(window, 'matchMedia').mockReturnValue(media);
    localStorage.removeItem('stillharbour-appearance');
    const view = render(<ThemeSettings />);
    expect(option('System')).toBeChecked();
    expect(document.documentElement).toHaveClass(dark ? 'dark' : 'light');
    expect(localStorage.getItem('stillharbour-appearance')).toBeNull();
    changeSystem();
    expect(document.documentElement).toHaveClass(dark ? 'dark' : 'light');
    expect(option('System')).toBeChecked();
    await select(dark ? 'Light' : 'Dark');
    const saved = dark ? 'light' : 'dark';
    expect(localStorage.getItem('stillharbour-appearance')).toBe(saved);
    changeSystem();
    expect(document.documentElement).toHaveClass(saved);
    changeSystem();
    expect(document.documentElement).toHaveClass(saved);
    await select('System');
    expect(localStorage.getItem('stillharbour-appearance')).toBe('system');
    expect(document.documentElement).toHaveClass(dark ? 'dark' : 'light');
    changeSystem();
    expect(document.documentElement).toHaveClass(dark ? 'dark' : 'light');
    expect(option('System')).toBeChecked();
    view.unmount();
    render(<ThemeSettings />);
    expect(option('System')).toBeChecked();
    changeSystem();
    expect(document.documentElement).toHaveClass(dark ? 'dark' : 'light');
  },
);

it('respects existing choices and remembers changes across app restarts', async () => {
  localStorage.setItem('stillharbour-appearance', 'dark');
  const view = render(<ThemeSettings />);
  expect(option('Dark')).toBeChecked();
  await select('Light');
  expect(document.documentElement).toHaveClass('light');
  expect(localStorage.getItem('stillharbour-appearance')).toBe('light');
  // The client-rendered desktop must not need an executable inline bootstrap.
  expect(document.querySelector('script:not([type="application/json"])')).toBeNull();
  view.unmount();
  render(<ThemeSettings />);
  expect(option('Light')).toBeChecked();
  await select('Dark');
  expect(document.documentElement).toHaveClass('dark');
  expect(localStorage.getItem('stillharbour-appearance')).toBe('dark');
});
