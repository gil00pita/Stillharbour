import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Box, Button, Flex, IconButton, Text } from '@chakra-ui/react';
import { Video, X } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { checkVideoSupport, openImportLink } from '../../ipc';
import { unavailableCodecs, videoNotice, type SupportCheck } from './support';

type SupportState = {
  result: SupportCheck | null;
  checking: boolean;
  dismissed: boolean;
  dismiss: () => void;
  check: (refresh?: boolean) => Promise<SupportCheck>;
};
const Support = createContext<SupportState | null>(null);

export function VideoSupportProvider({ children }: { children: ReactNode }) {
  const [result, setResult] = useState<SupportCheck | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [checking, setChecking] = useState(false);
  // One check per app session, shared by gallery and viewer. Explicit
  // rechecks replace the cached result without starting concurrent workers.
  const current = useRef<Promise<SupportCheck> | null>(null);
  const pending = useRef(false);
  const check = useCallback((refresh = false) => {
    if (current.current && (!refresh || pending.current)) return current.current;
    pending.current = true;
    setChecking(true);
    current.current = (async () => {
      const native = await checkVideoSupport().catch(() => null);
      const value = { native, codecs: unavailableCodecs(document.createElement('video')) };
      setResult(value);
      pending.current = false;
      setChecking(false);
      return value;
    })();
    return current.current;
  }, []);
  return (
    <Support.Provider
      value={{ result, checking, dismissed, dismiss: () => setDismissed(true), check }}
    >
      {children}
    </Support.Provider>
  );
}

function useSupport(active: boolean) {
  const support = useContext(Support);
  const check = support?.check;
  useEffect(() => {
    if (active && check) void check();
  }, [active, check]);
  return support;
}

function GetVlc() {
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        loading={opening}
        onClick={async () => {
          setOpening(true);
          setFailed(false);
          try {
            await openImportLink('https://www.videolan.org/vlc/');
          } catch {
            setFailed(true);
          } finally {
            setOpening(false);
          }
        }}
      >
        Get VLC
      </Button>
      {failed && (
        <Text role="alert" fontSize="sm">
          Open videolan.org/vlc in your browser to get VLC.
        </Text>
      )}
    </>
  );
}

export function VideoSupportNotice({ active }: { active: boolean }) {
  const support = useSupport(active);
  const [rechecked, setRechecked] = useState(false);
  const [repaired, setRepaired] = useState(false);
  if (!active || !support?.result || support.dismissed) return null;
  const { message, install } = videoNotice(support.result);
  if (!message && !rechecked) return null;
  return (
    <Flex
      gap="2"
      align="center"
      flexWrap="wrap"
      bg="bg.panel"
      borderWidth="1px"
      borderColor="border.control"
      px="3"
      py="2"
      mb="2"
      borderRadius="panel"
    >
      <AppIcon icon={Video} />
      <Box flex="1" minW="min(100%, 14rem)" role="status" aria-live="polite">
        <Text fontSize="sm" fontWeight="semibold">
          {message ? 'Video support is limited' : 'Video support is ready'}
        </Text>
        {message && (
          <Text fontSize="sm" color="fg.secondary">
            {message}
          </Text>
        )}
        {repaired && (
          <Text fontSize="sm" color="fg.secondary">
            VLC is ready. To refresh failed previews, generate thumbnails in Settings → Preview
            cache.
          </Text>
        )}
      </Box>
      {install && <GetVlc />}
      {message && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={support.checking}
          onClick={async () => {
            const next = await support.check(true);
            setRechecked(true);
            setRepaired(
              support.result?.native?.platform === 'windows' &&
                support.result.native.decoder !== 'ready' &&
                next.native?.platform === 'windows' &&
                next.native.decoder === 'ready',
            );
          }}
        >
          Check again
        </Button>
      )}
      <IconButton
        type="button"
        variant="ghost"
        size="sm"
        aria-label="Dismiss video notification"
        onClick={support.dismiss}
      >
        <AppIcon icon={X} />
      </IconButton>
    </Flex>
  );
}

// The viewer is a native modal dialog. Keep help inside it, and only
// mount it once the original is confirmed available but unsupported.
export function VideoPlaybackHelp() {
  const support = useSupport(true);
  const native = support?.result?.native;
  if (!native || native.platform === 'other') return null;
  if (native.vlc) return <Text fontSize="sm">Try Open with → VLC.</Text>;
  return <GetVlc />;
}
