import { Box, Flex, Heading, Stack, Text } from '@chakra-ui/react';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Button } from '@/components/Button';
import { RootSetup } from '@/components/RootSetup';
import { SegmentedControl } from '@/components/SegmentedControl';
import { MobileSetup } from '@/components/MobileSetup';
import {
  emptyMobile,
  layouts,
  readSetup,
  saveSetup,
  validAddress,
} from '../../utils/setup-preferences';

type RootProps = ComponentProps<typeof RootSetup>;
type Draft = Parameters<RootProps['onSave']>;
const steps = ['Library', 'Mobile', 'Backup'] as const;
const choices = [
  { value: 'later', label: 'Not now' },
  { value: 'setup', label: 'Set up' },
] as const;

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
  const [useMobile, setUseMobile] = useState(initial.mobile !== null);
  const [backup, setBackup] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const previous = useRef(step);
  useEffect(() => {
    if (previous.current !== step) {
      const choice =
        step === 2
          ? options.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')
          : null;
      (choice ?? title.current)?.focus();
      previous.current = step;
    }
  }, [step]);
  const preview = layouts.find((p) => p.pattern === layout) ?? layouts[0]!;
  const valid = !useMobile || validAddress(mobile);
  async function finish(values: Draft, quick = false) {
    if (root.busy || !layout) return;
    try {
      await onFinish(values, layout, (id) => {
        try {
          saveSetup(id, {
            layout,
            mobile: quick ? initial.mobile : useMobile ? mobile : null,
          });
          if (!quick && backup) localStorage.setItem('stillharbour.open-backup.' + id, 'true');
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
      <Heading
        as="h2"
        fontSize={step === 2 ? 'md' : 'xl'}
        fontWeight="semibold"
        ref={title}
        tabIndex={-1}
      >
        {
          [
            'Set up your library',
            'Will you sync photos from a phone?',
            'Would you like to set up backups?',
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
            <Stack
              flexBasis="100%"
              gap="2"
              minW="0"
              borderTopWidth="1px"
              borderColor="border"
              pt="4"
            >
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
          ref={options}
          gap="4"
          border="1px solid {colors.border}"
          borderRadius="panel"
          p={{ base: '4', md: '5' }}
        >
          {step === 1 ? (
            <>
              <SegmentedControl
                label="Mobile sync"
                choices={choices}
                value={useMobile ? 'setup' : 'later'}
                disabled={root.busy}
                onChange={(choice) => setUseMobile(choice === 'setup')}
              />
              {useMobile ? (
                <>
                  <Text m="0">
                    Save an address for later. Phone pairing and uploads are unavailable in this
                    build.
                  </Text>
                  <MobileSetup value={mobile} onChange={setMobile} disabled={root.busy} />
                </>
              ) : (
                <Text m="0" color="fg.muted">
                  You can prepare a phone connection later in Utilities → Devices.
                </Text>
              )}
            </>
          ) : (
            <>
              <SegmentedControl
                label="Encrypted backup"
                choices={choices}
                value={backup ? 'setup' : 'later'}
                disabled={root.busy}
                onChange={(choice) => setBackup(choice === 'setup')}
              />
              <Text m="0" color="fg.muted">
                {backup
                  ? 'When you reopen Stillharbour, Backup will open so you can review a snapshot profile and repository. This build cannot run backups or restores.'
                  : 'You can review snapshot profiles and restore options later in Utilities → Backup.'}
              </Text>
              <Stack gap="1" bg="bg.subtle" p="4" borderRadius="control" overflowWrap="anywhere">
                <Text m="0" fontWeight="semibold">
                  {draft?.[0]}
                </Text>
                <Text m="0" fontSize="sm">
                  {preview.name} ·{' '}
                  {useMobile ? 'https://' + mobile.hostname + ':' + mobile.port : 'Mobile sync off'}
                </Text>
              </Stack>
            </>
          )}
          <Flex justify="space-between" gap="3" wrap="wrap">
            <Button disabled={root.busy} onClick={() => setStep(step - 1)}>
              Back
            </Button>
            {step === 1 ? (
              <Button className="primary" disabled={!valid || root.busy} onClick={() => setStep(2)}>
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
