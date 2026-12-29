import { Field, Flex, Grid, Heading, Stack, Text } from '@chakra-ui/react';
import { useEffect, useState, type FormEvent } from 'react';
import type { LibraryRequest, WebServerStatus } from '@/bindings';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Switch } from '@/components/Switch';
import { errorMessage, libraryData } from '@/ipc';
import {
  DEFAULT_LOCAL_PORT,
  mobileOrigin,
  proxyTarget,
  type MobileAddress,
} from '@/utils/setup-preferences';

type Props = {
  address: MobileAddress | null;
  addressChanged?: boolean;
  onAddressLock: (locked: boolean) => void;
};

function passwordError(password: string) {
  if (!password.trim() || Array.from(password).length < 12) return 'Use at least 12 characters.';
  if (new TextEncoder().encode(password).length > 128)
    return 'Use at most 128 bytes. Some characters use several bytes.';
  if (/\p{Cc}/u.test(password)) return 'Remove control characters.';
  return '';
}

export function WebServerSettings({ address, addressChanged = false, onAddressLock }: Props) {
  const [status, setStatus] = useState<WebServerStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const enabled = status?.enabled ?? false;
  const origin = address && address.port !== '80' ? mobileOrigin(address) : null;
  const activeOrigin =
    enabled && status?.configuredOrigin?.startsWith('https://') ? status.configuredOrigin : null;
  const localPort = Number(address?.localPort ?? DEFAULT_LOCAL_PORT);
  const localUrl = 'http://127.0.0.1:' + (status?.localPort ?? localPort) + '/';
  const passwordIssue = passwordError(password);
  const mismatch = password !== confirmation;

  useEffect(() => {
    let current = true;
    libraryData({ kind: 'web_server_status' }, 'web_server').then(
      (data) => {
        if (current) setStatus(data);
      },
      () => {
        if (current)
          setError('Could not read the web server status. Open the desktop app and retry.');
      },
    );
    return () => {
      current = false;
    };
  }, [revision]);
  useEffect(() => {
    onAddressLock(enabled || busy);
  }, [enabled, busy, onAddressLock]);

  async function change(request: LibraryRequest, message: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setStatus(await libraryData(request, 'web_server'));
      setNotice(message);
    } catch (reason) {
      setError(
        request.kind === 'set_web_password'
          ? 'Could not set the password. Check the password requirements and try again.'
          : errorMessage(reason),
      );
    } finally {
      setBusy(false);
    }
  }
  function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!status || busy || passwordIssue || mismatch) return;
    void change(
      { kind: 'set_web_password', login: { password } },
      enabled
        ? 'Password changed. All browsers have been signed out.'
        : 'Login password set for this desktop session.',
    );
    setPassword('');
    setConfirmation('');
  }
  function toggle(checked: boolean) {
    if (!checked)
      void change(
        { kind: 'disable_web_server' },
        'Web server off. All browsers have been signed out.',
      );
    else if (ready)
      void change(
        { kind: 'enable_web_server', origin, local_port: localPort },
        'Web server on. You can sign in on this computer now.',
      );
  }
  async function copyAddress(url: string) {
    setNotice('');
    setError('');
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Login URL copied.');
    } catch {
      setError('Could not copy the URL. Select the address and copy it manually.');
    }
  }

  const ready = !addressChanged && status?.passwordSet;
  return (
    <Stack
      as="section"
      aria-labelledby="web-server-title"
      gap="3"
      className="settings-section"
      borderBottom="1px solid {colors.border}"
      py="8"
    >
      <Heading as="h2" id="web-server-title" fontSize="md" fontWeight="semibold">
        Web server
      </Heading>
      <Text m="0" color="fg.muted" fontSize="sm">
        Anyone with the login password can browse cached previews across this library. Browser
        access is read-only. Guest links work separately.
      </Text>
      <Field.Root unstyled css={{ '& .switch-field': { width: '100%', display: 'flex' } }}>
        <Switch
          label="Enable web server"
          checked={enabled}
          disabled={busy || !status || (!enabled && !ready)}
          onChange={toggle}
        />
      </Field.Root>
      {enabled ? (
        <>
          <Flex align="center" gap="3" wrap="wrap">
            <Text m="0" overflowWrap="anywhere" fontWeight="medium">
              {localUrl}
            </Text>
            <Button type="button" onClick={() => void copyAddress(localUrl)}>
              Copy local URL
            </Button>
          </Flex>
          {activeOrigin && (
            <Flex align="center" gap="3" wrap="wrap">
              <Text m="0" overflowWrap="anywhere" fontWeight="medium">
                {activeOrigin}/
              </Text>
              <Button type="button" onClick={() => void copyAddress(activeOrigin + '/')}>
                Copy login URL
              </Button>
            </Flex>
          )}
          <Text m="0" color="fg.muted" fontSize="sm">
            The local URL works on this computer only. Turn off the server to change the address or
            sign out all browsers.
          </Text>
        </>
      ) : addressChanged ? (
        <Text m="0">Save your address changes above before enabling the web server.</Text>
      ) : (
        status && (
          <Text m="0" overflowWrap="anywhere">
            {status.passwordSet
              ? 'Turn on the server to sign in at ' + localUrl
              : 'Set a login password below to enable the server.'}
          </Text>
        )
      )}
      {!addressChanged && (enabled ? !activeOrigin : !origin) && (
        <Text m="0" color="fg.muted" fontSize="sm">
          Local access only. Save an HTTPS hostname above to sign in from other devices.
        </Text>
      )}
      {address && !addressChanged && (enabled ? activeOrigin : origin) && (
        <Text m="0" color="fg.muted" fontSize="sm" overflowWrap="anywhere">
          For other devices, forward / and /online/* from {activeOrigin ?? origin} to{' '}
          {proxyTarget(address)} through a trusted HTTPS proxy on this computer. Preserve Host,
          Origin and Authorization, set X-Forwarded-Proto to https and disable caching. Keep access
          on your private network.
        </Text>
      )}
      <Heading as="h3" fontSize="sm" mt="2">
        Login password
      </Heading>
      <Text m="0" fontSize="sm" color="fg.muted">
        {status?.passwordSet ? 'Password set. Changing it signs out all browsers. ' : ''}
        Choose a unique password for Stillharbour. The password and server setting reset when you
        quit the desktop app.
      </Text>
      <Stack asChild gap="3">
        <form onSubmit={savePassword}>
          <Grid gap="3" templateColumns={{ base: '1fr', md: '1fr 1fr' }}>
            <Field.Root invalid={!!password && !!passwordIssue}>
              <Field.Label>New login password</Field.Label>
              <Input
                type="password"
                autoComplete="new-password"
                maxLength={128}
                disabled={!status || busy}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <Field.HelperText>At least 12 characters, up to 128 bytes.</Field.HelperText>
              <Field.ErrorText>{passwordIssue}</Field.ErrorText>
            </Field.Root>
            <Field.Root invalid={!!confirmation && mismatch}>
              <Field.Label>Confirm login password</Field.Label>
              <Input
                type="password"
                autoComplete="new-password"
                maxLength={128}
                disabled={!status || busy}
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              />
              <Field.ErrorText>Passwords don’t match.</Field.ErrorText>
            </Field.Root>
          </Grid>
          <Button
            alignSelf="start"
            type="submit"
            disabled={!status || busy || !!passwordIssue || mismatch}
          >
            {status?.passwordSet ? 'Change password' : 'Set password'}
          </Button>
        </form>
      </Stack>
      {notice && (
        <Text m="0" role="status">
          {notice}
        </Text>
      )}
      {error && (
        <Text m="0" role={status ? 'alert' : 'status'} color="fg.error">
          {error}
        </Text>
      )}
      {!status && error && (
        <Button
          type="button"
          alignSelf="start"
          onClick={() => {
            setError('');
            setRevision((value) => value + 1);
          }}
        >
          Retry web server status
        </Button>
      )}
    </Stack>
  );
}
