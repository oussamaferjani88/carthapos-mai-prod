import { HardDrive, Monitor, Usb } from 'lucide-react';
import LicenseConfigurator from '../forms/LicenseConfigurator';
import ChoiceCards from '../forms/ChoiceCards';

interface Step4LicenseProps {
  licenseType: string;
  expirationDate: string;
  onLicenseTypeChange: (value: string) => void;
  onExpirationDateChange: (value: string) => void;
  bindingType: string;
  onBindingTypeChange: (value: string) => void;
  usbDrives: any[];
  selectedUSB: string;
  onUSBChange: (value: string) => void;
  onDetectUSB: () => void;
  forcePortableMode?: boolean;
  onForcePortableModeChange?: (checked: boolean) => void;
  loading: boolean;
  /** A client: the licence is always for life, only how it is activated is theirs to choose. */
  isUserMode?: boolean;
  summary?: { name: string; sector: string; modules: number };
}

const BINDINGS = [
  { id: 'MACHINE', title: 'Sur un PC', text: 'La caisse marche sur le PC où vous l\'activez. Le plus simple.', icon: Monitor },
  { id: 'USB', title: 'Avec une clé USB', text: 'La caisse marche seulement quand la clé est branchée.', icon: Usb },
  { id: 'HYBRID', title: 'Un PC et une clé USB', text: 'Il faut le bon PC et la clé branchée. Le plus strict.', icon: HardDrive },
];

export default function Step4License({ isUserMode, summary, ...props }: Step4LicenseProps) {
  if (!isUserMode) return <LicenseConfigurator {...props} />;
  const recap = [
    ['Commerce', summary?.name],
    ['Activité', summary?.sector],
    ['Modules', summary?.modules],
    ['Licence', 'À vie, sans abonnement'],
  ].filter(([, value]) => value);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Où la caisse va-t-elle fonctionner ?</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">Dans le doute, gardez « Sur un PC ».</p>
      </div>
      <ChoiceCards
        label="Où la caisse va-t-elle fonctionner ?"
        choices={BINDINGS}
        value={props.bindingType || 'MACHINE'}
        onChange={props.onBindingTypeChange}
        disabled={props.loading}
      />
      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold">Votre caisse</h2>
        <dl className="mt-3 grid grid-cols-2 gap-4 text-sm lg:grid-cols-4">
          {recap.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[13px] text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 break-words font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
