import { Switch } from '@/components/Switch';
import { Box, Field, Flex, Heading, Stack, Text } from '@chakra-ui/react';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Button } from '@/components/Button';
import { RootSetup } from '@/components/RootSetup';
import { SegmentedControl } from '@/components/SegmentedControl';
import { MobileSetup } from '@/components/MobileSetup';
import {
  emptyMobile,
  layouts,
  mobileOrigin,
  proxyTarget,
  readSetup,
  saveSetup,
  services,
  type SetupService,
  validAddress,
} from '../../utils/setup-preferences';

type RootProps = ComponentProps<typeof RootSetup>;
type Draft = Parameters<RootProps['onSave']>;
const steps = ['Library', 'Services', 'Hostname', 'Review'] as const;
const options = {
  faces: [
    'Face recognition',
    'Group similar faces on this computer. Review matches in People before saving names.',
  ],
  duplicates: [
    'Duplicates',
    'Compare indexed files and companions for exact matches. Nothing is deleted.',
  ],
  backup: [
    'Backup',
    'Queue setup of an encrypted snapshot profile. This build cannot run backups or restores.',
  ],
  mobile: [
    'Mobile sync',
    'Choose a hostname next and queue phone setup. Pairing and uploads aren’t supported in this build.',
  ],
} as const;

export function FirstRunWizard({
  catalogId,
  onFinish,
  ...root
}: Omit<RootProps, 'onSave'> & {
  catalogId: string | null;
  onFinish: (draft: Draft, layout: string, commit: (id: string) => void) => Promise<void>;
}) {
  const [initial] = useState(() => readSetup(catalogId));
  const [step, setStep] = useState(0);
  const [layout, setLayout] = useState('');
  const [mobile, setMobile] = useState(initial.mobile ?? emptyMobile);
  const [selected, setSelected] = useState<SetupService[]>([]);
  const [backupStep, setBackupStep] = useState('reopen');
  const useMobile = selected.includes('mobile');
  const [draft, setDraft] = useState<Draft | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step > 0) title.current?.focus();
  }, [step]);
  const preview = layouts.find((p) => p.pattern === layout) ?? layouts[0]!;
  const valid = (!useMobile && !mobile.hostname) || validAddress(mobile);
  async function finish(values: Draft, quick = false) {
    if (root.busy || !layout) return;
    try {
      await onFinish(values, layout, (id) => {
        try {
          saveSetup(id, {
            layout,
            mobile: quick ? initial.mobile : mobile.hostname ? mobile : null,
            pending: quick ? [] : selected,
          });
          if (!quick && selected.includes('backup') && backupStep === 'reopen')
            localStorage.setItem('stillharbour.open-backup.' + id, 'true');
        } catch (error) {
          root.onError(error);
        }
      });
    } catch (e) {
      root.onError(e);
    }
  }
  return (
    <Stack gap="4">
      <Flex as="ol" aria-label="Setup progress" gap="3" p="0" m="0" listStyleType="none">
        {steps.map((label, index) => (
          <Box
            key={label}
            as="li"
            flex="1"
            borderTop="3px solid"
            borderColor={index <= step ? 'brand.solid' : 'border.control'}
            pt="2"
            fontSize="sm"
            fontWeight={step === index ? 'semibold' : 'medium'}
            color={step === index ? 'fg' : 'fg.muted'}
            aria-current={step === index ? 'step' : undefined}
          >
            {index + 1}. {label}
          </Box>
        ))}
      </Flex>
      <Heading as="h2" fontSize="xl" fontWeight="semibold" ref={title} tabIndex={-1}>
        {
          [
            'Set up your library',
            'Choose services',
            useMobile ? 'Add a hostname for mobile sync' : 'Add a hostname (optional)',
            'Review your library',
          ][step]
        }
      </Heading>
      <Box hidden={step !== 0}>
        <RootSetup
          {...root}
          layoutRequired={!layout}
          onSave={async (...values) => finish(values, true)}
          onNext={(...values) => {
            setDraft(values);
            setStep(1);
          }}
          extraSettings={
            <Stack flexBasis="100%" gap="2" minW="0" borderTop="1px solid {colors.border}" pt="4">
              <SegmentedControl
                label="Folder structure"
                value={layout}
                choices={layouts.map((item) => ({ label: item.name, value: item.pattern }))}
                disabled={root.busy}
                onChange={setLayout}
              />
              <Text m="0" fontSize="sm" fontWeight="medium" overflowWrap="anywhere">
                {layout
                  ? 'Photos / ' + preview.example.join(' / ')
                  : 'Choose a folder structure to continue.'}
              </Text>
              <Text m="0" fontSize="sm" color="fg.muted">
                Stillharbour creates Photos and a hidden .stillharbour folder for the database.
                Reopen the app to import photos. Change the layout later in Settings.
              </Text>
            </Stack>
          }
        />
      </Box>
      {step > 0 && (
        <Stack
          gap="4"
          border="1px solid {colors.border}"
          borderRadius="panel"
          p={{ base: '4', md: '5' }}
        >
          {step === 1 && (
            <>
              <Text color="fg.muted">
                Scans run once after you add photos and indexing finishes. Track or cancel queued
                tasks in Activity.
              </Text>
              {services.map((service) => (
                <Field.Root
                  key={service}
                  borderTop="1px solid {colors.border}"
                  pt="2"
                  css={{ '& .switch-field': { width: '100%', display: 'flex' } }}
                >
                  <Switch
                    label={options[service][0]}
                    checked={selected.includes(service)}
                    disabled={root.busy}
                    onChange={(checked) =>
                      setSelected((items) =>
                        checked ? [...items, service] : items.filter((item) => item !== service),
                      )
                    }
                  />
                  <Field.HelperText>{options[service][1]}</Field.HelperText>
                </Field.Root>
              ))}
            </>
          )}
          {step === 2 && (
            <>
              <Text color="fg.muted">
                {useMobile
                  ? 'Enter the address your phone will use to find this computer. Saving it won’t start a transfer.'
                  : 'For desktop sharing, save an address now or leave the hostname blank and add it later in Settings.'}
              </Text>
              <MobileSetup value={mobile} onChange={setMobile} disabled={root.busy} />
            </>
          )}
          {step === 3 && (
            <>
              <Stack gap="2" bg="bg.subtle" p="4" borderRadius="control" overflowWrap="anywhere">
                <Text fontWeight="semibold">{draft?.[0]}</Text>
                <Text>{preview.name}</Text>
                <Text>{mobile.hostname ? mobileOrigin(mobile) : 'No hostname'}</Text>
                {mobile.hostname && mobile.port !== '80' && (
                  <Text>Local proxy target · {proxyTarget(mobile)}</Text>
                )}
                <Text>
                  {selected.length
                    ? 'Activity queue: ' + selected.map((item) => options[item][0]).join(', ')
                    : 'No optional services selected'}
                </Text>
              </Stack>
              {selected.includes('backup') && (
                <>
                  <SegmentedControl
                    label="Set up your backup profile"
                    choices={[
                      { value: 'reopen', label: 'When I reopen' },
                      { value: 'later', label: 'Later from Activity' },
                    ]}
                    value={backupStep}
                    disabled={root.busy}
                    onChange={setBackupStep}
                  />
                  <Text color="fg.muted">
                    Choose a repository in Backups after creating your library. No backup or
                    schedule starts automatically.
                  </Text>
                </>
              )}
              {useMobile && (
                <Text color="fg.muted">
                  Mobile sync will stay in Activity as a setup reminder. This build can’t pair a
                  phone or receive photos.
                </Text>
              )}
            </>
          )}
          <Flex justify="space-between" gap="3" wrap="wrap">
            <Button disabled={root.busy} onClick={() => setStep(step - 1)}>
              Back
            </Button>
            {step < 3 ? (
              <Button
                className="primary"
                disabled={(step === 2 && !valid) || root.busy}
                onClick={() => setStep(step + 1)}
              >
                Next
              </Button>
            ) : (
              <Button
                className="primary"
                disabled={!valid || !draft || root.busy}
                onClick={() => {
                  if (draft) void finish(draft);
                }}
              >
                {root.busy ? 'Creating library…' : 'Create library'}
              </Button>
            )}
          </Flex>
        </Stack>
      )}
    </Stack>
  );
}
