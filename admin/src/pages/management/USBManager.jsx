import { useState, useEffect, useMemo } from 'react';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { 
  Usb, 
  RefreshCw, 
  CheckCircle, 
  AlertCircle, 
  HardDrive,
  FileText
} from 'lucide-react';
import { usbApi, licensesApi } from '../../lib/api';
import { plural, sectorName } from '../../lib/labels';
import PageHeader from '../../components/shared/PageHeader';
import { askConfirm } from '../../components/shared/ask';
import { EmptyList, matches, Pager, SearchBox, usePaged } from '../../components/shared/ListTools';
import toast from 'react-hot-toast';

export default function USBManager() {
  const [usbDrives, setUsbDrives] = useState([]);
  const [licenses, setLicenses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [verificationResults, setVerificationResults] = useState({});

  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState(null);
  const filtered = useMemo(() => licenses.filter((l) => matches(query, [l.client?.name, l.licenseKey])), [licenses, query]);
  const paged = usePaged(filtered, 10, query);

  const write = async (drive) => {
    const ok = await askConfirm(`Écrire la licence de ${chosen.client?.name} sur ${drive.label || drive.path} ?`, {
      text: `Clé : ${drive.path}. Un fichier de licence déjà présent sur cette clé est remplacé.`,
      confirm: 'Écrire',
    });
    if (ok) writeLicenseToUSB(drive.path, chosen);
  };

  useEffect(() => {
    loadLicenses();
    detectUSBDrives();
  }, []);

  const loadLicenses = async () => {
    try {
      const response = await licensesApi.getAll();
      setLicenses(response.data);
    } catch (error) {
      console.error('Error loading licenses:', error);
      toast.error('Erreur lors du chargement des licences');
    } finally {
      setListLoading(false);
    }
  };

  // The page says by itself what it found: a message only when somebody asked.
  const detectUSBDrives = async (asked = false) => {
    try {
      setLoading(true);
      const response = await usbApi.getDrives();
      setUsbDrives(response.data.drives);
      
      if (!asked) return;
      if (response.data.drives.length === 0) {
        toast('Aucune clé USB trouvée');
      } else {
        toast.success(`${plural(response.data.drives.length, 'clé USB', 'clés USB')}`);
      }
    } catch (error) {
      console.error('Error detecting USB drives:', error);
      if (asked) toast.error('Les clés USB n\'ont pas pu être lues');
    } finally {
      setLoading(false);
    }
  };

  const verifyLicenseOnUSB = async (drivePath) => {
    try {
      const response = await usbApi.verifyLicense(drivePath);
      setVerificationResults(prev => ({
        ...prev,
        [drivePath]: {
          status: 'found',
          content: response.data.content,
          path: response.data.path
        }
      }));
      toast.success('Fichier de licence trouvé sur la clé USB');
    } catch (error) {
      setVerificationResults(prev => ({
        ...prev,
        [drivePath]: {
          status: 'not_found',
          error: error.response?.data?.error || 'Fichier de licence non trouvé'
        }
      }));
      toast.error('Aucun fichier de licence trouvé sur cette clé USB');
    }
  };

  const writeLicenseToUSB = async (drivePath, license) => {
    try {
      // Générer le fichier de licence
      const licenseFileResponse = await licensesApi.generateFile(license.id);
      
      // Écrire sur la clé USB
      await usbApi.writeLicense({
        drivePath: drivePath,
        licenseContent: licenseFileResponse.data.content,
        licenseKey: license.licenseKey
      });
      
      toast.success(`Licence ${license.licenseKey} écrite sur la clé USB`);
      
      // Vérifier immédiatement après l'écriture
      await verifyLicenseOnUSB(drivePath);
    } catch (error) {
      console.error('Error writing license to USB:', error);
      toast.error(error.response?.data?.error || 'Erreur lors de l\'écriture sur la clé USB');
    }
  };

  const formatBytes = (bytes) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const getVerificationBadge = (drivePath) => {
    const result = verificationResults[drivePath];
    if (!result) return null;
    
    if (result.status === 'found') {
      return <Badge variant="default" className="bg-green-600"><CheckCircle className="mr-1 h-3 w-3" />Licence trouvée</Badge>;
    } else {
      return <Badge variant="secondary"><AlertCircle className="mr-1 h-3 w-3" />Aucune licence</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clés USB"
        description="Écrire le fichier de licence d'un client sur une clé, ou voir ce qu'une clé contient."
        actions={
          <Button onClick={() => detectUSBDrives(true)} disabled={loading}>
            <RefreshCw className={loading ? 'animate-spin' : ''} />
            Chercher les clés
          </Button>
        }
      />

      {/* Liste des clés USB */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center">
            <HardDrive className="mr-2 h-5 w-5" />
            Clés branchées
          </CardTitle>
          <CardDescription>
            Sur le PC où tourne le serveur
          </CardDescription>
        </CardHeader>
        <CardContent>
          {usbDrives.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Usb className="mx-auto h-12 w-12 mb-4" />
              <h3 className="text-lg font-medium mb-2">Aucune clé USB branchée</h3>
              <p className="mb-4">
                Branchez une clé sur ce PC, puis cherchez à nouveau.
              </p>
              <Button variant="outline" onClick={() => detectUSBDrives(true)} disabled={loading}>
                <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                Chercher à nouveau
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {usbDrives.map((drive, index) => (
                <div key={index} className="p-4 border rounded-lg">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-3">
                      <Usb className="h-5 w-5 text-primary" />
                      <div>
                        <h3 className="font-medium">{drive.label}</h3>
                        <p className="text-sm text-muted-foreground">{drive.path}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-medium">
                        {formatBytes(drive.freeSpace)} / {formatBytes(drive.size)}
                      </p>
                      <p className="text-xs text-muted-foreground">libre / total</p>
                    </div>
                  </div>
                  
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center space-x-2">
                      {getVerificationBadge(drive.path)}
                    </div>
                    
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => verifyLicenseOnUSB(drive.path)}
                      >
                        <FileText className="mr-2 h-4 w-4" />
                        Voir ce qu'elle contient
                      </Button>
                      
                      <Button size="sm" disabled={!chosen} onClick={() => write(drive)}>
                        Écrire la licence choisie
                      </Button>
                    </div>
                  </div>
                  
                  {/* Résultat de vérification */}
                  {verificationResults[drive.path] && (
                    <div className="mt-3 p-3 bg-muted rounded">
                      {verificationResults[drive.path].status === 'found' ? (
                        <div>
                          <p className="text-sm font-medium text-green-700 mb-1">
                            Fichier de licence trouvé
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Chemin: {verificationResults[drive.path].path}
                          </p>
                        </div>
                      ) : (
                        <div>
                          <p className="text-sm font-medium text-orange-700 mb-1">
                            {verificationResults[drive.path].error}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden py-0">
        <div className="space-y-3 border-b p-5">
          <h2 className="font-semibold">Licence à écrire</h2>
          <SearchBox value={query} onChange={setQuery} placeholder="Client ou clé de licence" />
        </div>
        {filtered.length === 0 ? (
          <EmptyList icon={FileText} title={listLoading ? 'Chargement…' : 'Aucune licence ne correspond'} />
        ) : (
          <ul className="divide-y" role="radiogroup" aria-label="Licence à écrire">
            {paged.rows.map((license) => (
              <li key={license.id}>
                <label className={`flex cursor-pointer items-center gap-3 px-5 py-3 ${chosen?.id === license.id ? 'bg-accent' : 'hover:bg-muted/40'}`}>
                  <input type="radio" name="license" className="size-4 accent-[var(--primary)]" checked={chosen?.id === license.id} onChange={() => setChosen(license)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{license.client?.name || '—'}</span>
                    <span className="block truncate font-mono text-xs text-muted-foreground">{license.licenseKey}</span>
                  </span>
                  <span className="hidden text-sm text-muted-foreground sm:block">{sectorName(license.sector)}</span>
                  <Badge variant={license.isActive ? 'success' : 'neutral'}>{license.isActive ? 'Active' : 'Inactive'}</Badge>
                </label>
              </li>
            ))}
          </ul>
        )}
        {filtered.length > 0 && <div className="border-t px-5 py-3"><Pager {...paged} size={10} onPage={paged.setPage} label="licences" /></div>}
      </Card>
    </div>
  );
}
