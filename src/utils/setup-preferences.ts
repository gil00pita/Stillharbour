import { presets, yearMonthPreset } from '@/components/OrganizationPresets';

export const layouts = presets.slice(0, 3);
export type Provider = 'duckdns' | 'noip' | 'custom';
export const DEFAULT_LOCAL_PORT = '47831';
export type MobileAddress = {
  provider: Provider;
  hostname: string;
  port: string;
  localPort?: string;
};
export const services = ['faces', 'duplicates', 'backup', 'mobile'] as const;
export type SetupService = (typeof services)[number];
export type SetupPreferences = {
  layout: string;
  mobile: MobileAddress | null;
  pending?: SetupService[];
};
export const emptyMobile: MobileAddress = {
  provider: 'duckdns',
  hostname: '',
  port: '443',
  localPort: DEFAULT_LOCAL_PORT,
};

export function validHostname({ provider, hostname }: MobileAddress) {
  return (
    ['duckdns', 'noip', 'custom'].includes(provider) &&
    typeof hostname === 'string' &&
    hostname.length <= 253 &&
    /^[a-z0-9.-]+$/i.test(hostname) &&
    /\.[a-z]+$/i.test(hostname) &&
    hostname.split('.').every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part)) &&
    (provider !== 'duckdns' || /^[a-z0-9-]+\.duckdns\.org$/i.test(hostname))
  );
}

export function validLocalPort(port: string) {
  return (
    typeof port === 'string' &&
    /^[1-9]\d{3,4}$/.test(port) &&
    Number(port) >= 1024 &&
    Number(port) <= 65535
  );
}

export function validPort(port: string) {
  return port === '443' || port === '80' || validLocalPort(port);
}

export function validAddress(value: MobileAddress) {
  return (
    validHostname(value) &&
    validPort(value.port) &&
    (value.localPort === undefined || validLocalPort(value.localPort))
  );
}

export function proxyTarget({ localPort = DEFAULT_LOCAL_PORT }: MobileAddress) {
  return 'http://127.0.0.1:' + localPort;
}

// Preserve the original settings format. Existing custom ports always use HTTPS.
export function mobileOrigin({ hostname, port }: MobileAddress) {
  const name = hostname.toLowerCase();
  if (port === '80') return 'http://' + name;
  return 'https://' + name + (port === '443' ? '' : ':' + port);
}

function key(catalog: string) {
  return 'stillharbour.setup.v1.' + catalog;
}
export function readSetup(catalog?: string | null): SetupPreferences {
  const fallback = { layout: yearMonthPreset.pattern, mobile: null };
  if (!catalog) return fallback;
  try {
    const value = JSON.parse(localStorage.getItem(key(catalog)) ?? 'null');
    return {
      layout: layouts.find((p) => p.pattern === value?.layout)?.pattern ?? fallback.layout,
      pending: services.filter(
        (item) => Array.isArray(value?.pending) && value.pending.includes(item),
      ),
      mobile:
        value?.mobile && validAddress(value.mobile)
          ? {
              provider: value.mobile.provider,
              hostname: value.mobile.hostname,
              port: value.mobile.port,
              localPort: value.mobile.localPort ?? DEFAULT_LOCAL_PORT,
            }
          : null,
    };
  } catch {
    return fallback;
  }
}
export function saveSetup(catalog: string | null, setup: SetupPreferences) {
  if (
    !catalog ||
    !layouts.some((p) => p.pattern === setup.layout) ||
    (setup.mobile && !validAddress(setup.mobile))
  )
    throw new Error('Review the library and mobile settings.');
  try {
    localStorage.setItem(key(catalog), JSON.stringify(setup));
  } catch {
    throw new Error(
      'Could not save preferences on this device. Check local storage and try again.',
    );
  }
}
