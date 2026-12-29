import { Box, Field, Flex, Heading, Stack, Text } from '@chakra-ui/react';
import { useState, type Ref } from 'react';
import { SharedLinks } from '@/components/ShareDialog';
import { Button } from '@/components/Button';
import { WebServerSettings } from '@/components/WebServerSettings';
import { Input } from '@/components/Input';
import { SegmentedControl } from '@/components/SegmentedControl';
import { checkMobileHost, errorMessage, openImportLink } from '../../ipc';
import {
  emptyMobile,
  DEFAULT_LOCAL_PORT,
  proxyTarget,
  validLocalPort,
  mobileOrigin,
  validHostname,
  validPort,
  readSetup,
  saveSetup,
  validAddress,
  type MobileAddress,
  type Provider,
} from '../../utils/setup-preferences';

const providers = {
  duckdns: { name: 'DuckDNS', url: 'https://www.duckdns.org/', example: 'family.duckdns.org' },
  noip: { name: 'No-IP', url: 'https://www.noip.com/', example: 'family.ddns.net' },
  custom: { name: 'Custom', url: '', example: 'photos.example.org' },
};

type Connection = 'https' | 'http' | 'custom';

export function MobileSetup({
  value,
  onChange,
  disabled = false,
}: {
  value: MobileAddress;
  onChange: (address: MobileAddress) => void;
  disabled?: boolean;
}) {
  const [connection, setConnection] = useState<Connection>(() =>
    value.port === '443' ? 'https' : value.port === '80' ? 'http' : 'custom',
  );
  const [customPort, setCustomPort] = useState('8443');
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const provider = providers[value.provider];
  const valid = validHostname(value) && validPort(value.port);
  const localPort = value.localPort ?? DEFAULT_LOCAL_PORT;
  function edit(next: MobileAddress) {
    setMessage('');
    setError('');
    onChange(next);
  }
  function changeConnection(next: Connection) {
    if (next === connection) return;
    // Leave custom input editable while typing e.g. 8080 or 4433.
    if (connection === 'custom') setCustomPort(value.port);
    setConnection(next);
    edit({ ...value, port: next === 'https' ? '443' : next === 'http' ? '80' : customPort });
  }
  async function review(kind: 'browser' | 'dns') {
    setWorking(true);
    setMessage('');
    setError('');
    try {
      if (kind === 'browser') {
        await openImportLink(provider.url);
        return;
      }
      const privateOnly = await checkMobileHost(value.hostname);
      if (privateOnly)
        setMessage(
          'DNS returned one private IPv4 address. This check doesn’t verify the server or its certificate.',
        );
      else
        setError(
          'Use local DNS to point this hostname only to the desktop’s private IPv4 address.',
        );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setWorking(false);
    }
  }
  return (
    <Stack gap="3">
      <SegmentedControl<Provider>
        label="Hostname provider"
        choices={[
          { label: 'DuckDNS', value: 'duckdns' },
          { label: 'No-IP', value: 'noip' },
          { label: 'Custom', value: 'custom' },
        ]}
        disabled={disabled || working}
        value={value.provider}
        onChange={(provider) => edit({ ...value, provider })}
      />
      {provider.url && (
        <Flex wrap="wrap" align="center" gap="3">
          <Text m="0" flex="1 1 16rem">
            Create or select a hostname in {provider.name}. Keep your password and update token
            there.
          </Text>
          <Button
            type="button"
            onClick={() => void review('browser')}
            disabled={working || disabled}
          >
            Open {provider.name}
          </Button>
        </Flex>
      )}
      <Text m="0" color="fg.muted">
        Point local DNS to this computer’s private IPv4 address. Leave port forwarding off.
      </Text>
      <Field.Root gap="2" invalid={!!value.hostname && !validHostname(value)}>
        <Field.Label unstyled fontSize="inherit" lineHeight="inherit" color="inherit">
          Hostname
        </Field.Label>
        <Input
          autoComplete="off"
          placeholder={provider.example}
          maxLength={253}
          disabled={disabled || working}
          value={value.hostname}
          onChange={(e) => edit({ ...value, hostname: e.target.value.trim().toLowerCase() })}
        />
        <Field.ErrorText>
          Enter a hostname like {provider.example}, without a URL, port or token.
        </Field.ErrorText>
      </Field.Root>
      <Flex gap="3" align="start" wrap="wrap">
        <Box flex="1 1 17rem" minW="0">
          <SegmentedControl<Connection>
            label="Connection"
            choices={[
              { label: 'HTTPS (443)', value: 'https' },
              { label: 'HTTP (80)', value: 'http' },
              { label: 'Custom port', value: 'custom' },
            ]}
            disabled={disabled || working}
            value={connection}
            onChange={changeConnection}
          />
        </Box>
        {connection === 'custom' && (
          <Field.Root gap="2" flex="0 0 8rem" invalid={!validPort(value.port)}>
            <Field.Label unstyled fontSize="inherit" lineHeight="inherit" color="inherit">
              Port
            </Field.Label>
            <Input
              minH="calc({sizes.control} + {spacing.2} + 2px)"
              inputMode="numeric"
              maxLength={5}
              value={value.port}
              disabled={disabled || working}
              onChange={(e) => edit({ ...value, port: e.target.value })}
            />
            <Field.ErrorText>Use 80, 443 or 1024–65535.</Field.ErrorText>
          </Field.Root>
        )}
      </Flex>
      <Text m="0" color="fg.muted" fontSize="sm">
        {value.port === '80'
          ? 'HTTP is unencrypted. You can save this address, but photo sharing and mobile sync require HTTPS.'
          : 'Use a trusted HTTPS certificate for this hostname.'}
      </Text>
      <Field.Root gap="2" invalid={!validLocalPort(localPort)}>
        <Field.Label unstyled fontSize="inherit" lineHeight="inherit" color="inherit">
          Local proxy port
        </Field.Label>
        <Flex align="center" gap="3" wrap="wrap" w="full">
          <Box flex="0 0 8rem">
            <Input
              inputMode="numeric"
              maxLength={5}
              disabled={disabled || working}
              value={localPort}
              onChange={(e) => edit({ ...value, localPort: e.target.value })}
            />
          </Box>
          {validLocalPort(localPort) && (
            <Text m="0" overflowWrap="anywhere" fontWeight="medium">
              {proxyTarget(value)}
            </Text>
          )}
        </Flex>
        <Field.ErrorText>Use a local port from 1024 to 65535.</Field.ErrorText>
        <Field.HelperText>
          Forward /s/* from your HTTPS proxy to this address. Keep the full path and Host header.
          For local login, set a password and enable the server in Settings → Web server.
        </Field.HelperText>
      </Field.Root>
      <Flex gap="3" align="center" wrap="wrap">
        <Button
          type="button"
          disabled={disabled || working || !valid}
          onClick={() => void review('dns')}
        >
          Check DNS
        </Button>
        {valid && (
          <Text m="0" overflowWrap="anywhere" fontWeight="medium">
            {mobileOrigin(value)}
          </Text>
        )}
      </Flex>
      {message && (
        <Text m="0" role="status">
          {message}
        </Text>
      )}
      {error && (
        <Text m="0" role="alert" color="fg.error">
          {error}
        </Text>
      )}
    </Stack>
  );
}

export function DevicePreferences({
  catalogId,
  hostnameRef,
}: {
  catalogId: string;
  hostnameRef?: Ref<HTMLHeadingElement>;
}) {
  const [locked, setLocked] = useState(false);
  const [stored, setStored] = useState(() => readSetup(catalogId).mobile);
  const [value, setValue] = useState(stored ?? emptyMobile);
  const savedAddress = stored ?? emptyMobile;
  const addressChanged =
    savedAddress.hostname !== value.hostname ||
    savedAddress.port !== value.port ||
    (savedAddress.localPort ?? DEFAULT_LOCAL_PORT) !== (value.localPort ?? DEFAULT_LOCAL_PORT);
  const [addressRevision, setAddressRevision] = useState(0);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  function persist(mobile: MobileAddress | null) {
    try {
      saveSetup(catalogId, { ...readSetup(catalogId), mobile });
      setStored(mobile);
      setValue(mobile ?? emptyMobile);
      if (!mobile) setAddressRevision((revision) => revision + 1);
      setError('');
      setSaved(true);
    } catch (e) {
      setSaved(false);
      setError(errorMessage(e));
    }
  }
  return (
    <>
      <Box
        as="section"
        className="settings-section"
        aria-labelledby="hostname-title"
        py="8"
        borderBottom="1px solid {colors.border}"
      >
        <Heading
          as="h2"
          id="hostname-title"
          ref={hostnameRef}
          tabIndex={-1}
          fontSize="md"
          fontWeight="semibold"
        >
          Hostname
        </Heading>
        <Text color="fg.muted" fontSize="sm" mt="2">
          Save an address for this library on this computer. Phone pairing and uploads aren’t
          supported in this build.
        </Text>
        <Stack gap="4" mt="6">
          <MobileSetup
            key={addressRevision}
            disabled={locked}
            value={value}
            onChange={(next) => {
              setValue(next);
              setSaved(false);
              setError('');
            }}
          />
          <Flex gap="3" wrap="wrap">
            <Button
              className="primary"
              type="button"
              disabled={locked || !validAddress(value)}
              onClick={() => persist(value)}
            >
              Save address
            </Button>
            <Button type="button" disabled={locked || !stored} onClick={() => persist(null)}>
              Forget address
            </Button>
          </Flex>
          {saved && (
            <Text m="0" role="status">
              {value.hostname
                ? 'Address saved on this computer. Mobile sync is off.'
                : 'Address removed from this computer.'}
            </Text>
          )}
          {error && (
            <Text m="0" role="alert" color="fg.error">
              {error}
            </Text>
          )}
        </Stack>
        <SharedLinks catalogId={catalogId} />
      </Box>
      <WebServerSettings
        address={stored}
        addressChanged={addressChanged}
        onAddressLock={setLocked}
      />
    </>
  );
}
