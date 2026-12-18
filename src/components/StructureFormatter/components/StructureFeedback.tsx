import { Text } from '@chakra-ui/react';

export function StructureFeedback({ error, stale }: { error: string | null; stale: boolean }) {
  return (
    <>
      {error && (
        <Text
          role="alert"
          className="error"
          css={{
            border: '1px solid {colors.border.control}',
            borderRadius: 'var(--control-radius)',
            background: '{colors.danger.bg}',
            color: '{colors.danger.fg}',
            padding: '16px 20px',
            margin: '24px 0 0',
            fontSize: '13px',
            lineHeight: '1.6',
            '& p': { margin: '0' },
            '& button': {
              marginTop: '12px',
              border: '1px solid currentColor',
              background: 'transparent',
              color: 'inherit',
              borderRadius: '4px',
              padding: '7px 12px',
            },
          }}
          mb="4"
        >
          {error}
        </Text>
      )}
      {stale && (
        <Text role="status" mb="4">
          The catalog has changed. Return to editing and build a fresh preview before continuing.
        </Text>
      )}
    </>
  );
}
