import {
  BookOpen,
  Bus,
  Clapperboard,
  Gift,
  HeartPulse,
  Home,
  MoreHorizontal,
  Plane,
  Receipt,
  Repeat,
  ShoppingBag,
  Sparkles,
  Tag,
  UtensilsCrossed,
  Wifi,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { Category } from '../../domain/types';

const ICONS: Record<string, LucideIcon> = {
  food: UtensilsCrossed,
  shopping: ShoppingBag,
  transport: Bus,
  entertainment: Clapperboard,
  bills: Receipt,
  rent: Home,
  utilities: Zap,
  internet: Wifi,
  subscriptions: Repeat,
  health: HeartPulse,
  education: BookOpen,
  personal: Sparkles,
  family: Gift,
  travel: Plane,
  others: MoreHorizontal,
  custom: Tag,
};

export function CategoryIcon({ category, size = 'md' }: { category?: Category; size?: 'sm' | 'md' }) {
  const Icon = ICONS[category?.icon ?? 'custom'] ?? Tag;
  const box = size === 'sm' ? 'size-8 rounded-lg' : 'size-10 rounded-xl';
  return (
    <span className={`grid shrink-0 place-items-center bg-white/[0.045] text-teal ring-1 ring-line ${box}`} aria-hidden>
      <Icon className={size === 'sm' ? 'size-4' : 'size-[18px]'} strokeWidth={1.8} />
    </span>
  );
}
