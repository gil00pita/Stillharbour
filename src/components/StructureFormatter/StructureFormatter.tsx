import { ArrowLeft } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { categoryFor, readStructure, saveStructure } from './structure-settings';
import { errorMessage, libraryData } from '../../ipc';
import { Box, Flex, Heading, IconButton, Text, useRecipe } from '@chakra-ui/react';
import { useEffect, useLayoutEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { LayoutTab } from '@/components/OrganizationPresets';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/Button';
import { SavedOrganizationPlans } from '@/components/SavedOrganizationPlans';
import type {
  LibraryOrganizationPreview,
  LibraryStatus,
  OrganizationTemplate,
} from '../../bindings';
import { structureFormatterRecipe } from './StructureFormatter.recipe';
import { useStructurePreview } from './use-structure-preview';
import { sessionPresets, simulationAvailable, type SessionPreset } from './structure-rules';
import { StructureProtection } from './components/StructureProtection';
import { StructureEditing } from './components/StructureEditing';
import { StructureFlowFooter } from './components/StructureFlowFooter';
import { StructureFeedback } from './components/StructureFeedback';
import { StructureReview } from './components/StructureReview';
import { SessionPresetsDialog } from './components/SessionPresetsDialog';
import {
  StructureSimulationComplete,
  StructureSimulationDialog,
} from './components/StructureSimulation';

export function StructureFormatter({
  status,
  catalogId,
  initialLayout,
  onLockChange,
  onBack,
}: {
  initialLayout?: string | undefined;
  onLockChange?: (locked: boolean) => void;
  onBack?: () => void;
  status: LibraryStatus;
  catalogId?: string | null;
}) {
  const styles = useRecipe({ recipe: structureFormatterRecipe })();
  const title = useRef<HTMLHeadingElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const fallbackScope = useId();
  const catalog = catalogId ?? fallbackScope;
  const [step, setStep] = useState<'edit' | 'review' | 'complete'>('edit');
  const [baseline, setBaseline] = useState(() => readStructure(catalogId, initialLayout));
  const [category, setCategory] = useState<LayoutTab>(() => categoryFor(baseline));
  const [template, setTemplate] = useState<OrganizationTemplate>(baseline);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedLayout, setSavedLayout] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);
  const [presetMode, setPresetMode] = useState<'save' | 'load' | null>(null);
  const [saved, setSaved] = useState(() => ({ catalog, presets: sessionPresets(catalog) }));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [completion, setCompletion] = useState<LibraryOrganizationPreview | null>(null);
  const workflow = useStructurePreview(status.revision);
  const { preview } = workflow;
  const dirty =
    Boolean(catalogId) &&
    (baseline.pattern !== template.pattern ||
      baseline.event !== template.event ||
      (baseline.filenameStemCase ?? 'preserve') !== (template.filenameStemCase ?? 'preserve') ||
      JSON.stringify(baseline.missingDate) !== JSON.stringify(template.missingDate));
  const working = saving || workflow.busy || workflow.paging || confirmOpen;
  const locked = dirty || working;
  useLayoutEffect(() => {
    onLockChange?.(locked);
    return () => onLockChange?.(false);
  }, [locked, onLockChange]);
  useEffect(() => {
    if (!locked) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [locked]);
  async function persist() {
    if (!catalogId || working || !dirty) return;
    const form = document.getElementById('structure-rules-form');
    if (form instanceof HTMLFormElement && !form.reportValidity()) return;
    setSaving(true);
    setSaveError(null);
    try {
      await libraryData(
        { kind: 'organization_template_examples', template },
        'organization_template_examples',
      );
      saveStructure(catalogId, template);
      setBaseline(template);
      setSavedLayout(true);
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }
  const presets = saved.catalog === catalog ? saved.presets : sessionPresets(catalog);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [step]);
  function update(patch: Partial<OrganizationTemplate>) {
    setSaveError(null);
    setSavedLayout(false);
    workflow.reset();
    setCompletion(null);
    setStep('edit');
    setTemplate((value) => ({ ...value, ...patch }));
  }
  function loadPreset(preset: SessionPreset) {
    setSaveError(null);
    setSavedLayout(false);
    workflow.reset();
    setCompletion(null);
    setTemplate({ ...preset.template });
    setCategory(preset.category);
    setStep('edit');
    setPresetMode(null);
  }
  async function build(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    if (await workflow.build(template)) setStep('review');
  }
  function edit() {
    setStep('edit');
  }
  return (
    <Box
      className="structure-page"
      css={[styles, { display: 'flex', flexDirection: 'column', minHeight: '0', height: '100%' }]}
    >
      <PageHeader>
        <Flex
          as="header"
          className="toolbar"
          css={{
            flexShrink: '0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            minHeight: '64px',
            padding: '12px 24px',
            borderBottom: '1px solid {colors.border}',
            background: '{colors.bg.toolbar}',
            '@media (max-width: 600px)': { minHeight: '64px', padding: '18px 24px' },
          }}
        >
          <Heading as="h1" ref={title} tabIndex={-1}>
            Structure Formatter
          </Heading>
          <Flex
            className="header-actions"
            css={{ display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            {onBack && (
              <IconButton
                type="button"
                aria-label="Back to Settings"
                title="Back to Settings"
                boxSize="control"
                disabled={locked}
                onClick={onBack}
              >
                <AppIcon icon={ArrowLeft} />
              </IconButton>
            )}
            <Button
              type="button"
              aria-label="Saved presets"
              disabled={working}
              onClick={() => setPresetMode('load')}
            >
              Presets
            </Button>
            <Button type="button" onClick={() => setPlansOpen(true)}>
              Saved plans
            </Button>
          </Flex>
        </Flex>
      </PageHeader>
      {(dirty || savedLayout || (working && onLockChange)) && (
        <Flex
          gap="3"
          px="4"
          py="2"
          align="center"
          wrap="wrap"
          bg="bg.subtle"
          borderBottom="1px solid {colors.border}"
        >
          <Text role={saveError ? 'alert' : 'status'} fontSize="sm" flex="1" m="0">
            {saveError ??
              (working
                ? 'Finish the current step before leaving Settings.'
                : dirty
                  ? 'Save or discard your changes before leaving Settings.'
                  : 'Folder structure saved on this device. No files moved.')}
          </Text>
          {dirty && (
            <>
              <Button
                disabled={working}
                onClick={() => {
                  workflow.reset();
                  setStep('edit');
                  setTemplate(baseline);
                  setCategory(categoryFor(baseline));
                  setSaveError(null);
                  setCompletion(null);
                }}
              >
                Discard changes
              </Button>
              <Button className="primary" disabled={working} onClick={() => void persist()}>
                {saving ? 'Saving…' : 'Save structure'}
              </Button>
            </>
          )}
        </Flex>
      )}
      <Box
        inert={saving}
        className="structure-content"
        css={{
          padding: '24px',
          overflow: 'auto',
          minHeight: '0',
          flex: '1',
          '& > *': { maxWidth: step === 'edit' ? '59rem' : '1120px', mx: 'auto' },
          '& #structure-rules-form': { pt: '4', pb: '4' },
          '@media (max-width: 760px)': { paddingInline: '16px' },
        }}
        ref={content}
      >
        <StructureFeedback error={workflow.error} stale={workflow.stale} />
        {step === 'edit' && (
          <StructureEditing
            template={template}
            category={category}
            workflow={workflow}
            onSubmit={build}
            onChange={update}
            onCategoryChange={setCategory}
            onLoad={(value) => {
              update(value);
              setCategory('custom');
            }}
          />
        )}
        {step === 'review' && preview?.complete && (
          <>
            <StructureReview
              key={preview.previewId}
              preview={preview}
              template={template}
              roots={status.roots}
              paging={workflow.paging}
              stale={workflow.stale}
              onPage={workflow.page}
              onEdit={edit}
              error={workflow.error}
            />
            <StructureProtection />
          </>
        )}
        {step === 'complete' && completion && (
          <StructureSimulationComplete
            preview={completion}
            onEdit={edit}
            onReview={() => setStep('review')}
          />
        )}
      </Box>
      <StructureFlowFooter
        step={step}
        busy={workflow.busy || saving}
        canSimulate={simulationAvailable(
          preview,
          workflow.stale,
          saving || workflow.paging || Boolean(workflow.error),
        )}
        onSave={() => setPresetMode('save')}
        onSimulate={() => setConfirmOpen(true)}
      />
      {presetMode && (
        <SessionPresetsDialog
          key={presetMode}
          mode={presetMode}
          catalog={catalog}
          template={template}
          category={category}
          presets={presets}
          onPresetsChange={(values) => setSaved({ catalog, presets: values })}
          onLoad={loadPreset}
          onClose={() => setPresetMode(null)}
        />
      )}
      {confirmOpen && preview && (
        <StructureSimulationDialog
          preview={preview}
          stale={workflow.stale}
          onValidate={workflow.validate}
          onClose={() => setConfirmOpen(false)}
          onComplete={(value) => {
            setCompletion(value);
            setConfirmOpen(false);
            setStep('complete');
          }}
        />
      )}
      {plansOpen && <SavedOrganizationPlans onClose={() => setPlansOpen(false)} />}
    </Box>
  );
}
