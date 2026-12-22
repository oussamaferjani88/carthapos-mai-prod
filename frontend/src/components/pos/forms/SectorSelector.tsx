import { Coffee, Croissant, Pill, Sandwich, Scissors, ShoppingBag, Store, Utensils, type LucideIcon } from 'lucide-react';
import ChoiceCards from './ChoiceCards';

interface SectorSelectorProps {
  sectors: Array<{ id: string; name: string; description?: string }>;
  selectedSectorId: string;
  onSectorChange: (value: string) => void;
  loading: boolean;
}

const ICONS: Record<string, LucideIcon> = {
  restaurant: Utensils,
  'fast-food': Sandwich,
  cafe: Coffee,
  bakery: Croissant,
  retail: ShoppingBag,
  pharmacy: Pill,
  beauty: Scissors,
};

export default function SectorSelector({ sectors, selectedSectorId, onSectorChange, loading }: SectorSelectorProps) {
  const list = Array.isArray(sectors) ? sectors : [];
  return (
    <ChoiceCards
      label="Secteur d'activité"
      choices={list.map((s) => ({ id: s.id, title: s.name, text: s.description, icon: ICONS[s.id] ?? Store }))}
      value={selectedSectorId}
      onChange={onSectorChange}
      disabled={loading}
    />
  );
}
