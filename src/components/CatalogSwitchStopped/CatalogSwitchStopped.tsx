import { Box, Heading, Text, chakra } from '@chakra-ui/react';
import type { CatalogSwitchState } from '../../backup/catalogSwitchState';

export function CatalogSwitchStopped({ state }: { state: CatalogSwitchState }) {
  return (
    <chakra.main
      className="catalog-switch-stopped"
      css={{
        maxWidth: '880px',
        minHeight: '100vh',
        marginInline: 'auto',
        padding: '48px 32px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: '20px',
        overflowWrap: 'anywhere',
      }}
      aria-label="Catalog switch session"
    >
      <Heading as="h1" unstyled>
        {state.phase === 'preparing'
          ? 'Preparing the catalog switch'
          : state.phase === 'prepared'
            ? 'Catalog switch awaits restart'
            : 'Catalog preparation was not confirmed'}
      </Heading>
      <Text>Backup, library changes and further requests are unavailable in this session.</Text>
      {state.phase === 'preparing' ? (
        <Text role="status">
          Keep Stillharbour open while it prepares the switch. Wait for the result before
          restarting.
        </Text>
      ) : state.phase === 'prepared' ? (
        <Box role="status">
          <Text>{state.prepared.message}</Text>
          <Text>
            Stillharbour kept your current catalog. The restored catalog is not confirmed active.
            Stillharbour will check it when you reopen the app.
          </Text>
          <Text>
            Transaction: <code>{state.prepared.transactionId}</code>
          </Text>
        </Box>
      ) : (
        <Text role="alert">{state.message}</Text>
      )}
      {state.phase !== 'preparing' && (
        <Text>
          Close and reopen Stillharbour to check the switch. If the switch is incomplete or invalid,
          Stillharbour may reject it. It won’t silently create an empty catalog.
        </Text>
      )}
      <Text>
        {state.sourceKind === 'retained_pre_restore' ? (
          <>
            Source: Local catalog saved before switch <code>{state.retainedTransactionId}</code>
          </>
        ) : (
          <>
            Source: Verified snapshot restore <code>{state.restoreJobId}</code>
          </>
        )}
      </Text>
      <Text>
        Catalog UUID: <code>{state.catalogId}</code>
      </Text>
    </chakra.main>
  );
}
