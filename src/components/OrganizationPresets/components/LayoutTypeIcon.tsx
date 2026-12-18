import { Calendar, Camera, MapPin, Tag, SlidersHorizontal } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import type { LayoutGroup } from '../presets';

const layoutIcons = {
  date: Calendar,
  location: MapPin,
  tags: Tag,
  camera: Camera,
  custom: SlidersHorizontal,
};

export function LayoutTypeIcon({ category }: { category: LayoutGroup | 'custom' }) {
  return <AppIcon icon={layoutIcons[category]} size={16} />;
}
