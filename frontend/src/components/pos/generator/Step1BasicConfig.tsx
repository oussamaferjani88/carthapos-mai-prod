import ClientSelector from '../forms/ClientSelector';
import SectorSelector from '../forms/SectorSelector';

interface Step1BasicConfigProps {
  clients: any[];
  sectors: any[];
  clientId: string;
  sectorId: string;
  onClientChange: (value: string) => void;
  onSectorChange: (value: string) => void;
  loading: boolean;
  isUserMode?: boolean;
  currentUser?: { name: string; email: string } | null;
}

export default function Step1BasicConfig({
  clients, sectors, clientId, sectorId,
  onClientChange, onSectorChange, loading,
  isUserMode = false, currentUser = null,
}: Step1BasicConfigProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Quelle est votre activité ?</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {isUserMode && currentUser?.name ? <>Caisse pour <strong className="font-medium text-foreground">{currentUser.name}</strong>. </> : null}
          Nous choisissons les bons modules pour vous. Vous pourrez les changer à l'étape suivante.
        </p>
      </div>

      {!isUserMode && (
        <ClientSelector clients={clients} selectedClientId={clientId} onClientChange={onClientChange} loading={loading} />
      )}

      <SectorSelector sectors={sectors} selectedSectorId={sectorId} onSectorChange={onSectorChange} loading={loading} />
    </div>
  );
}
