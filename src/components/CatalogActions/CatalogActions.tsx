import { CalendarDays, Bookmark } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Text } from '@chakra-ui/react';
import { useState } from 'react';
import { Button } from '@/components/Button';
import { CatalogOrganizer } from '@/components/CatalogOrganizer';
import { SavedOrganizationPlans } from '@/components/SavedOrganizationPlans';
import type { AssetQuery, LibraryStatus } from '../../bindings';
import { defaultQuery } from '../../library/model';

export function CatalogActions({
  status,
  onBrowse,
  onRefresh,
}: {
  status: LibraryStatus;
  onBrowse: (query: AssetQuery) => void;
  onRefresh: () => Promise<void>;
}) {
  const [open, setOpen] = useState<'catalog' | 'plans' | null>(null);
  return (
    <>
      <Button
        type="button"
        className="toolbar-secondary"
        aria-label="Catalog"
        title="Catalog"
        onClick={() => setOpen('catalog')}
      >
        <AppIcon icon={CalendarDays} size={16} />
        <Text as="span" className="toolbar-action-label">
          Catalog
        </Text>
      </Button>
      <Button
        type="button"
        className="toolbar-secondary"
        aria-label="Saved plans"
        title="Saved plans"
        onClick={() => setOpen('plans')}
      >
        <AppIcon icon={Bookmark} size={16} />
        <Text as="span" className="toolbar-action-label">
          Saved plans
        </Text>
      </Button>
      {open === 'catalog' && (
        <CatalogOrganizer
          roots={status.roots}
          query={defaultQuery}
          selection={null}
          selectionCount={0}
          onBrowse={onBrowse}
          onChanged={onRefresh}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'plans' && <SavedOrganizationPlans onClose={() => setOpen(null)} />}
    </>
  );
}
