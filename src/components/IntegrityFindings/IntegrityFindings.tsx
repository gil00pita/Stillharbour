import { folderDisplayPath } from '@/utils/folder-display-path';
import { UtilityTable, CompactColumn } from '@/components/UtilityTable';
import { Box, Heading, Table, Text, chakra } from '@chakra-ui/react';
import { useState } from 'react';
import type { InspectionFinding } from '../../bindings';
import { Button } from '@/components/Button';

function needsAttention(row: InspectionFinding) {
  return (
    row.error !== null ||
    row.inventory !== 'present' ||
    [
      'suspected_corrupt',
      'confirmed_decode_failure',
      'changed_during_read',
      'decoder_warning',
    ].includes(row.content) ||
    row.checksum === 'changed_since_baseline'
  );
}
export function IntegrityFindings({ rows }: { rows: InspectionFinding[] }) {
  const [attention, setAttention] = useState(false);
  const flagged = rows.filter(needsAttention);
  const visible = attention ? flagged : rows;
  return (
    <chakra.section className="integrity-findings" aria-label="File health findings">
      <Heading as="h2" unstyled>
        File health findings
      </Heading>
      {rows.some((row) => row.checksum === 'changed_since_baseline') && (
        <Text fontSize="sm">A changed checksum can reflect an edit. It does not prove damage.</Text>
      )}
      <chakra.dl
        className="inspection-metrics"
        css={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: '4',
          py: '3',
          borderBlock: '1px solid {colors.border}',
          fontVariantNumeric: 'tabular-nums',
          '& > div': { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2' },
          '& dt': { color: 'fg.secondary', fontSize: 'sm' },
          '& dd': { m: 0, fontSize: 'md', fontWeight: 600, overflowWrap: 'anywhere' },
          '@media (max-width: 800px)': { gridTemplateColumns: 'repeat(2, minmax(0,1fr))' },
        }}
      >
        <Box>
          <dt>Files on this page</dt>
          <dd>{rows.length}</dd>
        </Box>
        <Box>
          <dt>Need attention</dt>
          <dd>{flagged.length}</dd>
        </Box>
        <Box>
          <dt>Not checked</dt>
          <dd>{rows.filter((row) => row.content === 'not_checked').length}</dd>
        </Box>
        <Box>
          <dt>Unavailable</dt>
          <dd>
            {
              rows.filter((row) => row.inventory === 'offline' || row.inventory === 'inaccessible')
                .length
            }
          </dd>
        </Box>
      </chakra.dl>
      <Box
        className="inspection-actions"
        css={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '2',
          alignItems: 'center',
          '& button[aria-pressed=true]': { fontWeight: 600 },
        }}
        role="group"
        aria-label="Health finding filters"
      >
        <Button aria-pressed={!attention} onClick={() => setAttention(false)}>
          All findings
        </Button>
        <Button aria-pressed={attention} onClick={() => setAttention(true)}>
          Needs attention
        </Button>
      </Box>
      <UtilityTable
        className="inspection-table-wrap"
        css={{
          width: '100%',
          overflow: 'auto',
          margin: '16px 0',
          '& table': {
            width: '100%',
            minWidth: '48rem',
            borderCollapse: 'collapse',
            fontSize: 'sm',
            overflowWrap: 'anywhere',
            lineHeight: 1.5,
          },
          '& thead': { bg: 'bg.panel' },
          '& tbody tr:hover': { bg: 'bg.panel' },
          '& caption': { textAlign: 'left', marginBottom: '8px' },
          '& th': {
            textAlign: 'left',
            verticalAlign: 'top',
            padding: '12px',
            borderBottom: '1px solid {colors.border}',
            fontWeight: '500',
          },
          '& td': {
            textAlign: 'left',
            verticalAlign: 'top',
            padding: '12px',
            borderBottom: '1px solid {colors.border}',
          },
          '& th small': {
            display: 'block',
            maxWidth: '20rem',
            overflowWrap: 'anywhere',
            fontWeight: '400',
            color: '{colors.fg.muted}',
          },
        }}
      >
        <Table.Root unstyled>
          <Table.Caption unstyled srOnly data-hidden="">
            Saved checks for files on this page
          </Table.Caption>
          <Table.Header unstyled>
            <Table.Row unstyled>
              <Table.ColumnHeader unstyled>File</Table.ColumnHeader>
              <Table.ColumnHeader unstyled>Presence</Table.ColumnHeader>
              <Table.ColumnHeader unstyled>Content check</Table.ColumnHeader>
              <Table.ColumnHeader unstyled>Checksum</Table.ColumnHeader>
              <Table.ColumnHeader unstyled>Coverage and next step</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body unstyled>
            {visible.map((row) => (
              <Table.Row unstyled key={row.id}>
                <Table.ColumnHeader unstyled scope="row">
                  <bdi>{row.name}</bdi>
                  <small>
                    <bdi>{folderDisplayPath(row.displayPath)}</bdi>
                  </small>
                </Table.ColumnHeader>
                <Table.Cell unstyled>
                  <CompactColumn>Presence</CompactColumn>
                  {row.inventory.replaceAll('_', ' ')}
                </Table.Cell>
                <Table.Cell unstyled>
                  <CompactColumn>Content check</CompactColumn>
                  {row.content.replaceAll('_', ' ')}
                </Table.Cell>
                <Table.Cell unstyled>
                  <CompactColumn>Checksum</CompactColumn>
                  {row.checksum.replaceAll('_', ' ')}
                </Table.Cell>
                <Table.Cell unstyled>
                  <CompactColumn>Coverage</CompactColumn>
                  {row.error?.message ?? row.coverage}
                  {row.inventory === 'offline' && (
                    <Text>
                      Reconnect the library and check again. An offline file may still be there.
                    </Text>
                  )}
                  {row.checksum === 'changed_since_baseline' && (
                    <Text>
                      Keep this version. Compare it with a separate backup before deciding which
                      version to use.
                    </Text>
                  )}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
        {!visible.length && (
          <Text role="status">
            {attention && rows.length
              ? 'No files on this page are flagged. Choose All findings to see unchecked files too.'
              : 'No file results on this page. Check the scan status to see what was covered.'}
          </Text>
        )}
      </UtilityTable>
    </chakra.section>
  );
}
