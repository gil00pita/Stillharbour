import { useEffect, useState } from 'react';
import { Box, Field, Flex, Grid, Heading, Image, Stack, Text } from '@chakra-ui/react';
import { CalendarPlus, Images, RefreshCw, Share2, Trash2 } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { DurationInput } from '@/components/DurationInput';
import { Input } from '@/components/Input';
import { NativeSelect } from '@/components/NativeSelect';
import { PageHeader } from '@/components/PageHeader';
import { GalleryAddress } from '@/components/ShareDialog';
import { durationMs, type DurationUnit } from '@/utils/duration-ms';
import type { LibraryRequest, SharedLink, SharedPhoto } from '../../bindings';
import { errorMessage, libraryData } from '../../ipc';

type Change = Extract<LibraryRequest, { kind: 'share_revoke' | 'share_extend' }>;
type Actions = { link: SharedLink; busy: boolean; change: (request: Change) => Promise<void> };
const day = 86400000;

function localDate(ms: number) {
  return new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function ExtendExpiry({ link, busy, change }: Actions) {
  const current = Number(link.expires);
  const [now] = useState(Date.now);
  const limit = now + 366 * day;
  // The selected date includes its entire local day, just as in ShareDialog.
  const max = localDate(new Date(localDate(limit) + 'T00:00:00').getTime() - 1);
  const min = localDate(new Date(localDate(current) + 'T23:59:59.999').getTime() + 1);
  const proposed = localDate(current + 7 * day);
  const [date, setDate] = useState(proposed > max ? max : proposed);
  const [mode, setMode] = useState<'date' | 'duration'>('date');
  const [amount, setAmount] = useState('1');
  const [unit, setUnit] = useState<DurationUnit>('days');
  const added = durationMs(amount, unit);
  const expires =
    mode === 'date' ? new Date(date + 'T23:59:59.999').getTime() : current + (added ?? NaN);
  const invalid = !Number.isFinite(expires) || expires <= current || expires > limit;
  return (
    <Stack gap="3" align="start">
      <Field.Root maxW="64">
        <Field.Label>Extend by</Field.Label>
        <NativeSelect
          disabled={busy}
          value={mode}
          onChange={(event) => setMode(event.target.value as 'date' | 'duration')}
        >
          <option value="date">Choosing a date</option>
          <option value="duration">Adding hours or days</option>
        </NativeSelect>
      </Field.Root>
      {mode === 'duration' ? (
        <>
          <DurationInput
            label="Time to add"
            amount={amount}
            unit={unit}
            disabled={busy}
            onAmount={setAmount}
            onUnit={setUnit}
          />
          <Text fontSize="sm" color={added !== null && invalid ? 'fg.error' : 'fg.muted'}>
            {added !== null && invalid
              ? 'The new expiry must be within one year from now.'
              : 'Time is added to the current expiry. The link and password stay the same.'}
          </Text>
        </>
      ) : min > max ? (
        <Text role="status">
          This link already expires at the latest available date. You can extend it closer to
          expiry.
        </Text>
      ) : (
        <Field.Root invalid={invalid}>
          <Field.Label>New expiry date</Field.Label>
          <Input
            maxW="64"
            type="date"
            value={date}
            min={min}
            max={max}
            disabled={busy}
            onChange={(event) => setDate(event.target.value)}
          />
          {invalid ? (
            <Field.ErrorText>Choose a later date within one year.</Field.ErrorText>
          ) : (
            <Field.HelperText>
              Access ends at the end of that day in your time zone. The link and password stay the
              same.
            </Field.HelperText>
          )}
        </Field.Root>
      )}
      <Button
        className="primary"
        disabled={invalid || busy}
        onClick={() =>
          void change({
            kind: 'share_extend',
            id: link.id,
            expected_expires: link.expires,
            expires: String(expires),
          })
        }
      >
        {mode === 'date' ? 'Save new date' : 'Add time'}
      </Button>
    </Stack>
  );
}

function Contents({ link }: { link: SharedLink }) {
  const [photos, setPhotos] = useState<SharedPhoto[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    void libraryData({ kind: 'share_contents', id: link.id }, 'shared_photos').then(
      (data) => {
        if (current) setPhotos(data);
      },
      (e) => {
        if (current) setError(errorMessage(e));
      },
    );
    return () => {
      current = false;
    };
  }, [link.id]);
  if (error)
    return (
      <Text role="alert" color="fg.error">
        {error}
      </Text>
    );
  if (!photos) return <Text role="status">Loading shared photos…</Text>;
  return (
    <Stack gap="4">
      <Grid templateColumns="repeat(auto-fill, minmax(8rem, 1fr))" gap="3">
        {photos.map((photo, index) => (
          <Box key={index} minW="0">
            <Image
              loading="lazy"
              src={'data:image/jpeg;base64,' + photo.preview}
              alt=""
              w="full"
              aspectRatio={1}
              objectFit="contain"
              bg="bg.subtle"
              borderRadius="control"
            />
            <Text dir="auto" mt="1" truncate title={photo.name} fontSize="sm">
              {photo.name}
            </Text>
          </Box>
        ))}
      </Grid>
    </Stack>
  );
}

function ShareRow({ link, busy, change }: Actions) {
  const [panel, setPanel] = useState<'photos' | 'extend' | 'delete' | null>(null);
  const [openedAt] = useState(Date.now);
  const label = link.album ?? link.cover.name;
  const count = link.count === 1 ? '1 photo' : link.count + ' photos';
  return (
    <Box
      as="section"
      aria-label={label}
      data-share-id={link.id}
      border="1px solid {colors.border}"
      bg="bg.panel"
      borderRadius="panel"
      p="4"
    >
      <Flex gap="4" align="center" wrap="wrap">
        <Image
          src={'data:image/jpeg;base64,' + link.cover.preview}
          alt=""
          boxSize="24"
          objectFit="cover"
          borderRadius="control"
        />
        <Box flex="1" minW="10rem">
          <Text color="fg.muted" fontSize="sm">
            {link.album ? 'Album · ' + count : link.count > 1 ? 'Selection · ' + count : 'Photo'}
          </Text>
          <Heading as="h2" fontSize="lg" my="1" truncate title={label}>
            <bdi>{label}</bdi>
            {!link.album && link.count > 1 ? ' + ' + (link.count - 1) : ''}
          </Heading>
          <Text truncate title={link.title} fontSize="sm" color="fg.muted">
            Shared as “<bdi>{link.title}</bdi>”
          </Text>
        </Box>
        <Box fontSize="sm" w="min(100%, 18rem)" lineHeight="tall">
          <Text fontWeight="medium">
            {link.active
              ? 'Expires '
              : Number(link.expires) <= openedAt
                ? 'Expired '
                : 'Link ended. It was set to expire '}
            {new Date(Number(link.expires)).toLocaleString(undefined, {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </Text>
          <Text color="fg.muted">
            {link.download ? 'View and download' : 'View only'}
            {link.upload ? ' · Uploads allowed' : ''}
          </Text>
          <Text color="fg.muted">
            {link.passcode
              ? 'Passcode required'
              : link.passwordRequired
                ? 'Password required'
                : 'Anyone with the link'}
          </Text>
          <Text fontWeight="medium">
            {link.opens === 0
              ? 'Not accessed yet'
              : link.opens === 1
                ? 'Accessed 1 time'
                : 'Accessed ' + link.opens + ' times'}
          </Text>
          {link.lastOpened && (
            <Text color="fg.muted">
              Last{' '}
              {new Date(Number(link.lastOpened)).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </Text>
          )}
        </Box>
      </Flex>
      <Box mt="3">
        {link.active ? (
          <GalleryAddress link={link} />
        ) : (
          <Text color="fg.muted">
            This link no longer works. Share the photos again to make a new one.
          </Text>
        )}
      </Box>
      <Flex gap="2" mt="3" wrap="wrap">
        <Button
          disabled={busy}
          aria-expanded={panel === 'photos'}
          onClick={() => setPanel(panel === 'photos' ? null : 'photos')}
        >
          <AppIcon icon={Images} />
          Review photos
        </Button>
        {link.active && (
          <Button
            disabled={busy}
            aria-expanded={panel === 'extend'}
            onClick={() => setPanel(panel === 'extend' ? null : 'extend')}
          >
            <AppIcon icon={CalendarPlus} />
            Extend expiry
          </Button>
        )}
        <Button
          disabled={busy}
          aria-expanded={panel === 'delete'}
          color="fg.error"
          _hover={{ bg: 'danger.bg' }}
          ms="auto"
          onClick={() => setPanel(panel === 'delete' ? null : 'delete')}
        >
          <AppIcon icon={Trash2} />
          {link.active ? 'Delete share' : 'Remove from list'}
        </Button>
      </Flex>
      {panel && (
        <Box borderTop="1px solid {colors.border}" mt="4" pt="4">
          {panel === 'photos' && <Contents link={link} />}
          {panel === 'extend' && <ExtendExpiry link={link} busy={busy} change={change} />}
          {panel === 'delete' && (
            <Stack gap="3">
              <Text>
                {link.active
                  ? 'Delete this share? The link will stop working immediately. Your photos, albums and received uploads will stay intact. Guests can keep copies they already saved.'
                  : 'Remove this record? Its access count will be lost. Your photos and albums will stay intact.'}
              </Text>
              <Flex justify="end" gap="2">
                <Button disabled={busy} onClick={() => setPanel(null)}>
                  Cancel
                </Button>
                <Button
                  disabled={busy}
                  color="danger.fg"
                  bg="danger.bg"
                  borderColor="danger.fg"
                  _hover={{ bg: 'bg.hover' }}
                  onClick={() => void change({ kind: 'share_revoke', id: link.id })}
                >
                  Confirm {link.active ? 'deletion' : 'removal'}
                </Button>
              </Flex>
            </Stack>
          )}
        </Box>
      )}
    </Box>
  );
}

export function SharedPage() {
  const [links, setLinks] = useState<SharedLink[] | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  function refresh() {
    setBusy(true);
    setError('');
    setNotice('');
    setRevision((value) => value + 1);
  }
  useEffect(() => {
    let current = true;
    void libraryData({ kind: 'share_list' }, 'shared_links')
      .then(
        (data) => {
          if (current) setLinks(data);
        },
        (e) => {
          if (current) setError(errorMessage(e));
        },
      )
      .finally(() => {
        if (current) setBusy(false);
      });
    return () => {
      current = false;
    };
  }, [revision]);
  useEffect(() => {
    const active = links?.filter((link) => link.active) ?? [];
    if (!active.length || busy || error) return;
    const next = Math.min(...active.map((link) => Number(link.expires)));
    const timer = setTimeout(refresh, Math.max(100, Math.min(day, next - Date.now() + 100)));
    return () => clearTimeout(timer);
  }, [links, busy, error]);
  async function change(request: Change) {
    const wasActive = links?.find((link) => link.id === request.id)?.active;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setLinks(await libraryData(request, 'shared_links'));
      setNotice(
        request.kind === 'share_extend'
          ? 'Expiry extended. The same link still works.'
          : wasActive
            ? 'Share deleted. The link has stopped working.'
            : 'Removed from the list.',
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader>
        <Flex as="header" className="toolbar">
          <Heading as="h1">Shared</Heading>
          <Button disabled={busy} onClick={refresh}>
            <AppIcon icon={RefreshCw} />
            Refresh
          </Button>
        </Flex>
      </PageHeader>
      <Box overflowY="auto" minH="0" flex="1" p="6">
        <Stack
          maxW="64rem"
          mx="auto"
          gap="4"
          css={{
            '& p': { marginBlock: '0' },
            '& [aria-expanded=true]': { bg: 'brand.selected', color: 'brand.solid' },
          }}
        >
          <Text color="fg.muted">
            These links show the photos you chose when sharing. Links stop working when you close
            Stillharbour. This list is kept until you switch or reset catalogs. Refresh to update
            the counts.
          </Text>
          {error && (
            <Text role="alert" color="fg.error">
              {error} Refresh to check active links.
            </Text>
          )}
          {notice && (
            <Text role="status" color="mint.fg">
              {notice}
            </Text>
          )}
          {busy && !links && <Text role="status">Loading shared links…</Text>}
          {!error && links?.length === 0 && (
            <Stack align="center" textAlign="center" py="10" gap="3">
              <AppIcon icon={Share2} size={36} />
              <Heading as="h2" fontSize="xl">
                No shares yet
              </Heading>
              <Text color="fg.muted">
                Share a selection in Photos or choose Share album in Albums / Tags.
              </Text>
            </Stack>
          )}
          {links?.map((link) => (
            <ShareRow key={link.id + link.expires} link={link} busy={busy} change={change} />
          ))}
        </Stack>
      </Box>
    </>
  );
}
