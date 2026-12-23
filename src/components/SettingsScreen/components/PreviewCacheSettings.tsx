import { ThumbnailJobAction } from '@/components/ThumbnailJobAction';
import { PreparationBanner } from '@/components/PreparationBanner';
import { Flex, Heading, Text, chakra } from '@chakra-ui/react';
import type { LibraryStatus } from '../../../bindings';
import { Button } from '@/components/Button';
import { activeScanJob } from '@/utils/job-activity';

export function PreviewCacheSettings({
  status,
  busy,
  onRefresh,
  onShowIssues,
  onReview,
}: {
  status: LibraryStatus | null;
  busy: boolean;
  onRefresh: () => Promise<void>;
  onShowIssues: (jobId: string) => void;
  onReview: (opener: HTMLButtonElement) => void;
}) {
  const active = status?.jobs.some(activeScanJob);
  return (
    <chakra.section
      className="settings-section"
      css={{
        padding: '32px 0',
        borderBottom: '1px solid {colors.border}',
        '& h2': {
          fontSize: '16px',
          fontWeight: '600',
          letterSpacing: '-0.01em',
          margin: '0 0 8px',
        },
        '& h3': { fontSize: '14px', margin: '0 0 8px' },
        '& > .help': { maxWidth: '72ch' },
        '& .view-switch': { margin: '16px 0', flexWrap: 'wrap', gap: '8px' },
        '& .view-switch > button': { fontSize: '13px !important' },
        '& .thumbnail-control': { fontSize: '13px' },
        '& .scan-options': { marginTop: '20px' },
      }}
      aria-labelledby="preview-cache-title"
    >
      <Heading as="h2" unstyled id="preview-cache-title">
        Preview cache
      </Heading>
      <Text
        className="help"
        css={{ fontSize: '13px', color: '{colors.fg.muted}', lineHeight: '20px', margin: '8px 0' }}
      >
        Generate thumbnails for one library or clear cached previews for all libraries. Originals
        and catalog notes stay unchanged.
      </Text>
      {active && (
        <Text color="fg.secondary" fontSize="sm" mb="3">
          Finish or cancel scans and thumbnail jobs, including paused jobs, before clearing
          previews.
        </Text>
      )}
      <Flex wrap="wrap" gap="2">
        <ThumbnailJobAction status={status} onRefresh={onRefresh} disabled={busy} />
        <Button
          type="button"
          disabled={busy || !status || active}
          onClick={(event) => {
            onReview(event.currentTarget);
          }}
        >
          Clear preview cache
        </Button>
      </Flex>
      {status && (
        <PreparationBanner
          status={status}
          rootId={null}
          onRefresh={onRefresh}
          onShowIssues={onShowIssues}
        />
      )}
    </chakra.section>
  );
}
