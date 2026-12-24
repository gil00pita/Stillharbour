import { folderDisplayPath } from '@/utils/folder-display-path';
import { Copy } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { useRef, useState, type MouseEvent } from 'react';
import { Box, Field, useRecipe, Heading, Text, chakra } from '@chakra-ui/react';
import type { DuplicatePage, FindingPage, InspectionJob, LibraryStatus } from '../../bindings';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { evidenceLabels, initialCleanupPolicy } from './model';
import { DuplicateDetail } from './components/DuplicateDetail';
import { CleanupRules } from './components/CleanupRules';
import { ReviewDialog } from './components/ReviewDialog';
import { duplicateStudioRecipe } from './DuplicateStudio.recipe';

export function DuplicateStudio({
  job,
  groups,
  findings,
  status,
  next,
}: {
  job: InspectionJob | null;
  groups: DuplicatePage | null;
  findings: FindingPage | null;
  status: LibraryStatus;
  next: () => void;
}) {
  const styles = useRecipe({ recipe: duplicateStudioRecipe })();
  const rulesOpener = useRef<HTMLButtonElement | null>(null);
  const recentOpener = useRef<HTMLButtonElement | null>(null);
  function openRules(event: MouseEvent<HTMLButtonElement>) {
    rulesOpener.current = event.currentTarget;
    setRules(true);
  }
  const [policy, setPolicy] = useState(initialCleanupPolicy);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All groups');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState(new Set<string>());
  const [rules, setRules] = useState(false);
  const [recent, setRecent] = useState(false);
  const inspecting = Boolean(job && ['queued', 'running', 'cancel_requested'].includes(job.state));
  const rows = groups?.groups ?? [];
  const matches = rows.filter((group) => {
    const names =
      findings?.rows
        .filter((row) => group.memberIds.includes(row.id))
        .map((row) => `${row.name} ${folderDisplayPath(row.displayPath)}`)
        .join(' ') ?? '';
    return (
      (filter === 'All groups' ||
        (filter === 'Exact matches' && group.evidence === 'exact_bytes') ||
        (filter === 'Needs review' && group.evidence !== 'exact_bytes')) &&
      `${evidenceLabels[group.evidence]} ${group.id} ${names}`
        .toLowerCase()
        .includes(search.toLowerCase())
    );
  });
  const current = matches.find((group) => group.id === selectedId) ?? matches[0];
  const exact = rows.filter((group) => group.evidence === 'exact_bytes');
  const candidates = rows
    .filter((group) => group.evidence !== 'hard_link_aliases')
    .reduce((total, group) => total + Math.max(0, group.memberCount - 1), 0);
  return (
    <Box as="section" css={styles} className="duplicate-studio" aria-label="Duplicate groups">
      <Box className="duplicate-summary">
        <Box>
          <Heading as="h2" unstyled>
            Duplicate groups
          </Heading>
        </Box>
        <Box className="duplicate-summary-actions">
          <Button
            onClick={(event) => {
              recentOpener.current = event.currentTarget;
              setRecent(true);
            }}
          >
            Recently Deleted
          </Button>
          <Button onClick={openRules}>Cleanup rules</Button>
        </Box>
      </Box>
      {rows.length > 0 && (
        <dl className="duplicate-totals">
          <Box>
            <dt>Groups on this page</dt>
            <dd>{rows.length}</dd>
          </Box>
          <Box>
            <dt>Potential duplicates</dt>
            <dd>{candidates}</dd>
          </Box>
          <Box>
            <dt>Exact-match groups</dt>
            <dd>{exact.length}</dd>
          </Box>
          <Box>
            <dt>Recoverable storage</dt>
            <dd>Not verified</dd>
          </Box>
        </dl>
      )}
      {rows.length > 0 && (
        <Text className="duplicate-safety-note">
          Read-only · Cleanup requires a verified keeper and recovery copy.
        </Text>
      )}
      <Box className="duplicate-workspace">
        {rows.length > 0 && (
          <Box className="duplicate-queue">
            <Box className="duplicate-queue-head">
              <Heading as="h3" unstyled>
                Duplicate clusters
              </Heading>
              <Field.Root>
                <Field.Label
                  className="screen-reader-status"
                  css={{
                    position: 'absolute',
                    width: '1px',
                    height: '1px',
                    overflow: 'hidden',
                    clipPath: 'inset(50%)',
                  }}
                >
                  Search duplicate groups
                </Field.Label>
                <Input
                  type="search"
                  placeholder="Search files or evidence…"
                  maxLength={256}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </Field.Root>
              <Box className="duplicate-filters" role="group" aria-label="Duplicate filters">
                {['All groups', 'Exact matches', 'Needs review', 'Can automate'].map((item) => (
                  <Button key={item} aria-pressed={filter === item} onClick={() => setFilter(item)}>
                    {item}
                  </Button>
                ))}
              </Box>
            </Box>
            {rows.length > 0 && (
              <Box className="duplicate-select-all">
                <label>
                  <input
                    type="checkbox"
                    checked={matches.length > 0 && matches.every((group) => selected.has(group.id))}
                    disabled={!matches.length}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? new Set(matches.map((group) => group.id))
                          : new Set(),
                      )
                    }
                  />{' '}
                  Select shown groups
                </label>
                <Text as="span">{selected.size} selected</Text>
              </Box>
            )}
            <Box className="duplicate-clusters">
              {matches.map((group, index) => {
                const observed = findings?.rows.find((row) => group.memberIds.includes(row.id));
                return (
                  <chakra.article
                    key={group.id}
                    className={`duplicate-cluster ${group.id === current?.id ? 'is-current' : ''}`}
                  >
                    <label className="duplicate-cluster-select">
                      <input
                        type="checkbox"
                        aria-label={`Select group ${index + 1}`}
                        checked={selected.has(group.id)}
                        onChange={(event) =>
                          setSelected((previous) => {
                            const value = new Set(previous);
                            if (event.target.checked) value.add(group.id);
                            else value.delete(group.id);
                            return value;
                          })
                        }
                      />
                    </label>
                    <Button
                      aria-pressed={group.id === current?.id}
                      onClick={() => setSelectedId(group.id)}
                    >
                      <Text as="span" className="duplicate-cluster-number" aria-hidden="true">
                        {String(index + 1).padStart(2, '0')}
                      </Text>
                      <Text as="span">
                        <strong>
                          <bdi>{observed?.name ?? evidenceLabels[group.evidence]}</bdi>
                        </strong>
                        <Text as="span">
                          {group.memberCount} files ·{' '}
                          {group.evidence === 'hard_link_aliases'
                            ? 'Shared object'
                            : `${Math.max(0, group.memberCount - 1)} potential duplicate${group.memberCount === 2 ? '' : 's'}`}
                        </Text>
                        <small>{evidenceLabels[group.evidence]}</small>
                        <small>Visual confidence: not measured</small>
                      </Text>
                    </Button>
                  </chakra.article>
                );
              })}
            </Box>
            {groups?.next && <Button onClick={next}>Next group page</Button>}
            {selected.size > 0 && (
              <Button onClick={openRules}>Review rules for {selected.size} groups</Button>
            )}
          </Box>
        )}
        <Box className="duplicate-inspector" gridColumn={rows.length ? undefined : '1 / -1'}>
          {current && job ? (
            <DuplicateDetail
              key={`${job.id}:${current.id}`}
              jobId={job.id}
              group={current}
              status={status}
              rule={policy.rule}
              onRule={(rule) => setPolicy((previous) => ({ ...previous, rule }))}
            />
          ) : (
            <Box className="duplicate-empty" role="status">
              <AppIcon icon={Copy} size={32} />
              <Heading as="h3" unstyled>
                {filter === 'Can automate'
                  ? 'Automatic cleanup is unavailable'
                  : rows.length
                    ? 'No groups match'
                    : inspecting
                      ? 'Finding duplicate clusters…'
                      : job
                        ? job.state === 'completed'
                          ? 'No duplicate groups found'
                          : 'No groups to show'
                        : 'Start with a duplicate inspection'}
              </Heading>
              <Text>
                {filter === 'Can automate'
                  ? 'Automatic cleanup requires verified keepers, companions and recovery.'
                  : rows.length
                    ? 'Try a different search or filter.'
                    : inspecting
                      ? 'Comparing the selected folders. Originals stay unchanged.'
                      : job
                        ? 'Only checked files are included.'
                        : 'Choose folders and a matching method above. Your originals stay in place.'}
              </Text>
            </Box>
          )}
        </Box>
      </Box>
      {rules && (
        <CleanupRules
          policy={policy}
          onPolicy={setPolicy}
          groups={rows.filter((group) => !selected.size || selected.has(group.id))}
          onClose={() => {
            setRules(false);
            rulesOpener.current?.focus();
          }}
        />
      )}
      {recent && (
        <RecentlyDeleted
          onClose={() => {
            setRecent(false);
            recentOpener.current?.focus();
          }}
        />
      )}
    </Box>
  );
}

function RecentlyDeleted({ onClose }: { onClose: () => void }) {
  return (
    <ReviewDialog title="Recently Deleted" onClose={onClose}>
      <Heading as="h3" unstyled>
        No files have been moved
      </Heading>
      <Text>
        Removal and undo are disabled until recovery is verified. Quarantine would not free space.
      </Text>
      <Button disabled>Undo removal unavailable</Button>
    </ReviewDialog>
  );
}
