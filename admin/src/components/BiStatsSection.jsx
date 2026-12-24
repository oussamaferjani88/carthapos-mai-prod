import { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { RefreshCw } from 'lucide-react';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Skeleton } from '../components/ui/skeleton';
import { fmtDuration } from '../lib/analytics';
import { businessTypeInfo } from '../lib/bi-labels';
import api from '../lib/api';

const REQUEST_STATUS_LABELS = {
  PENDING_REVIEW: 'En attente',
  REQUEST_INFO: 'Infos requises',
  APPROVED: 'Approuvée',
  PROCESSING_ETL: 'Traitement en cours',
  DATA_REVIEW: 'Révision des données',
  GENERATING_DASHBOARD: 'Génération',
  READY_FOR_REVIEW: 'Prêt à réviser',
  PUBLISHED: 'Publié',
  COMPLETED: 'Terminée',
  REJECTED: 'Refusée',
  CANCELLED: 'Annulée',
  PROVISIONING_FAILED: 'Préparation échouée',
};

const DASHBOARD_STATUS_LABELS = {
  GENERATING: 'Génération',
  DRAFT: 'Brouillon',
  IN_PROGRESS: 'En cours',
  READY_FOR_REVIEW: 'Prêt à réviser',
  PUBLISHED: 'Publié',
  SUPERSEDED: 'Remplacé',
  ARCHIVED: 'Archivé',
  FAILED: 'Échec',
};

const UPLOAD_STATUS_LABELS = {
  UPLOADED: 'Déposé',
  VALIDATING: 'Validation',
  PROCESSING: 'Traitement',
  COMPLETED: 'Terminé',
  FAILED: 'Échec',
  CANCELLED: 'Annulé',
};

const CATEGORY_LABELS = {
  REQUEST: 'Demande',
  DASHBOARD: 'Tableau de bord',
  PAYMENT: 'Paiement',
  VALIDATION: 'Validation',
  SYSTEM: 'Système',
};

function mapToChart(map, labels) {
  return Object.entries(map || {})
    .map(([key, value]) => ({ name: labels?.[key] || key, value: typeof value === 'number' ? value : 0 }))
    .sort((a, b) => b.value - a.value);
}

/** One row per name, longest first: the bar shows the share, the figure is written beside it. */
function BarList({ title, rows, format = (value) => value.toLocaleString('fr-FR') }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <Card className="gap-4 p-5">
      <h3 className="font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Rien pour l'instant</p>
      ) : (
        <dl className="space-y-3 text-sm">
          {rows.map((row) => (
            <div key={row.name}>
              <div className="flex justify-between gap-3">
                <dt className="truncate">{row.name}</dt>
                <dd className="font-medium tabular-nums">{format(row.value)}</dd>
              </div>
              <div className="mt-1 h-2 rounded-r bg-muted" aria-hidden="true">
                <div className="h-full rounded-r bg-primary" style={{ width: `${(row.value / max) * 100}%` }} />
              </div>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}

export default function BiStatsSection() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/bi/stats');
      setData(res.data?.data || null);
    } catch (error) {
      console.error(error);
      toast.error('Impossible de charger les statistiques BI');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const requests = data?.requests || {};
  const dashboards = data?.dashboards || {};
  const uploads = data?.uploads || {};
  const notifications = data?.notifications || {};
  const durations = data?.durations || {};
  const templates = typeof data?.templates === 'number' ? data.templates : 0;
  const multiVersionCount = typeof dashboards.multiVersionCount === 'number' ? dashboards.multiVersionCount : 0;

  const durationRows = [
    { name: 'Traitement des données', value: durations.avgEtlSec || 0 },
    { name: 'Préparation du tableau', value: durations.avgGenerationSec || 0 },
    { name: 'De la demande au tableau', value: durations.avgRequestDurationSec || 0 },
  ].filter((row) => row.value > 0);

  const figures = [
    { label: 'Demandes', value: requests.total },
    { label: 'Tableaux de bord', value: dashboards.total },
    { label: 'Dont en plusieurs versions', value: multiVersionCount },
    { label: 'Modèles prêts', value: templates },
  ];

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Analyses des clients</h2>
        <Button variant="outline" onClick={load} disabled={loading}>
          <RefreshCw className={loading ? 'animate-spin' : ''} /> Actualiser
        </Button>
      </div>

      {loading ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-44 rounded-lg" />)}
        </div>
      ) : (
        <>
          <Card className="grid grid-cols-2 gap-x-4 gap-y-5 p-5 lg:grid-cols-4">
            {figures.map((figure) => (
              <div key={figure.label}>
                <p className="text-2xl font-semibold tabular-nums">{figure.value ?? '—'}</p>
                <p className="text-sm text-muted-foreground">{figure.label}</p>
              </div>
            ))}
          </Card>
          <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
            <BarList title="Où en sont les demandes" rows={mapToChart(requests.byStatus, REQUEST_STATUS_LABELS)} />
            <BarList title="Demandes par activité" rows={mapToChart(data?.requestsByBusinessType).map((row) => ({ ...row, name: businessTypeInfo(row.name).label }))} />
            <BarList title="Tableaux de bord" rows={mapToChart(dashboards.byStatus, DASHBOARD_STATUS_LABELS)} />
            <BarList title="Fichiers reçus" rows={mapToChart(uploads.byStatus, UPLOAD_STATUS_LABELS)} />
            <BarList title="Notifications" rows={mapToChart(notifications.byCategory, CATEGORY_LABELS)} />
            <BarList title="Temps moyen" rows={durationRows} format={fmtDuration} />
          </div>
        </>
      )}
    </section>
  );
}
