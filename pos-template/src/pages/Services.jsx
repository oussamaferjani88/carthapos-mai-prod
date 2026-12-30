import { useState, useEffect, useRef } from 'react';
import { usePermissions } from '../contexts/PermissionsContext';
import {
  Briefcase,
  Plus, 
  Edit2, 
  Trash2, 
  Clock,
  Tag,
  MoreHorizontal
} from 'lucide-react';
import { toast } from 'sonner';
import { useMoney } from '../hooks/useMoney';
import { plainError } from '../lib/loyalty';

// Components
import { ListFrame, PageHeader, SearchField, StatStrip } from '../components/PageKit';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Badge } from '../components/ui/badge';
import { Switch } from '../components/ui/switch';
import { 
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from '../components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { tr } from '@/lib/i18n';

const EMPTY = { name: '', description: '', duration: '60', price: '', category: '', is_active: true };

export default function Services() {
  const { moneyCents, currency } = useMoney();
  const { canCreate, canUpdate, canDelete } = usePermissions('services');
  const permsRef = useRef({ canCreate, canUpdate, canDelete });
  permsRef.current = { canCreate, canUpdate, canDelete };
  const permGuard = (action) => {
    const p = permsRef.current;
    const ok = action === 'create' ? p.canCreate : action === 'delete' ? p.canDelete : p.canUpdate;
    if (!ok) toast.error(tr('Action non autorisée : vous avez un accès en lecture seule sur les services.'));
    return ok;
  };
  const formatPrice = (price) => moneyCents(Math.round((Number(price) || 0) * 100));

  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingService, setEditingService] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [formData, setFormData] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadServices();
  }, []);

  const loadServices = async () => {
    try {
      setLoading(true);
      
      if (window.electronAPI) {
        const servicesData = await window.electronAPI.getServices();
        setServices(servicesData);
        // The category being shown may have lost its last service.
        setSelectedCategory((now) => (now === 'all' || servicesData.some((service) => service.category === now) ? now : 'all'));
      } else {
        // Fallback pour le développement web
        setServices([
          {
            id: 1,
            name: 'Coupe Homme',
            description: tr('Coupe de cheveux classique pour homme'),
            duration: 30,
            price: 25,
            category: 'Coiffure',
            is_active: 1,
            created_at: new Date().toISOString()
          },
          {
            id: 2,
            name: 'Coupe Femme',
            description: tr('Coupe de cheveux pour femme avec shampoing'),
            duration: 45,
            price: 35,
            category: 'Coiffure',
            is_active: 1,
            created_at: new Date().toISOString()
          },
          {
            id: 3,
            name: 'Coloration',
            description: tr('Coloration complète avec produits professionnels'),
            duration: 120,
            price: 80,
            category: 'Coloration',
            is_active: 1,
            created_at: new Date().toISOString()
          },
          {
            id: 4,
            name: 'Manucure',
            description: tr('Soin complet des ongles avec vernis'),
            duration: 60,
            price: 40,
            category: 'Beauté',
            is_active: 1,
            created_at: new Date().toISOString()
          },
          {
            id: 5,
            name: 'Massage Relaxant',
            description: tr('Massage de détente de 60 minutes'),
            duration: 60,
            price: 70,
            category: 'Bien-être',
            is_active: 1,
            created_at: new Date().toISOString()
          },
          {
            id: 6,
            name: 'Consultation Médicale',
            description: tr('Consultation générale avec médecin'),
            duration: 30,
            price: 50,
            category: 'Médical',
            is_active: 1,
            created_at: new Date().toISOString()
          }
        ]);
      }
    } catch (error) {
      console.error('Error loading services:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy || !permGuard(editingService ? 'update' : 'create')) return;
    const price = Number(String(formData.price).trim().replace(',', '.'));
    if (String(formData.price).trim() === '' || !Number.isFinite(price) || price < 0) { toast.error(tr('Prix invalide')); return; }
    const service = { ...formData, price, duration: Number(formData.duration) };
    setBusy(true);
    try {
      if (editingService) await window.electronAPI.updateService(editingService.id, service);
      else await window.electronAPI.addService(service);
      setDialogOpen(false);
      toast.success(editingService ? tr('Service modifié') : tr('Service créé'));
      loadServices();
    } catch (error) {
      toast.error(plainError(error));
    } finally {
      setBusy(false);
    }
  };

  const openCreateDialog = () => {
    setEditingService(null);
    setFormData(EMPTY);
    setDialogOpen(true);
  };

  const openEditDialog = (service) => {
    setEditingService(service);
    setFormData({
      name: service.name,
      description: service.description || '',
      duration: String(service.duration ?? 30),
      price: String(service.price ?? 0),
      category: service.category || '',
      is_active: Number(service.is_active ?? 1) === 1,
    });
    setDialogOpen(true);
  };

  const deleteService = async (service) => {
    if (!permGuard('delete')) return;
    if (!window.confirm(tr('Supprimer « {name} » ? Les ventes et les rendez-vous passés restent.', { name: service.name }))) return;
    try {
      await window.electronAPI.deleteService(service.id);
      toast.success(tr('Service supprimé'));
      loadServices();
    } catch (error) {
      toast.error(plainError(error), { duration: 8000 });
    }
  };

  // Filter services based on search and category
  const filteredServices = services.filter(service => {
    const matchesSearch = service.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         service.description?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === 'all' || service.category === selectedCategory;
    
    return matchesSearch && matchesCategory;
  });

  // Get unique categories
  const categories = ['all', ...new Set(services.map(s => s.category).filter(Boolean))];

  // Calculate stats
  const stats = {
    total: services.length,
    active: services.filter(s => s.is_active).length,
    categories: categories.length - 1,
    avgPrice: services.length > 0 ? services.reduce((sum, s) => sum + Number(s.price || 0), 0) / services.length : 0
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title={tr('Services')} subtitle={tr('Vos prestations, leur durée et leur prix')}>
        {canCreate ? <Button className="h-11" onClick={openCreateDialog}><Plus className="me-1.5 h-4 w-4" />{' '}{tr('Nouveau service')}</Button> : null}
      </PageHeader>

      <StatStrip
        items={[
          { label: tr('Services'), value: stats.total },
          { label: tr('Actifs'), value: stats.active },
          { label: tr('Catégories'), value: stats.categories },
          { label: tr('Prix moyen'), value: formatPrice(stats.avgPrice) },
        ]}
      />

      <div className="flex flex-wrap gap-2">
        <SearchField value={searchTerm} onChange={setSearchTerm} placeholder={tr('Rechercher un service…')} />
            <Select value={selectedCategory} onValueChange={setSelectedCategory}>
              <SelectTrigger className="h-11 w-[210px] bg-card">
                <SelectValue placeholder={tr('Toutes les catégories')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tr('Toutes les catégories')}</SelectItem>
                {categories.filter(cat => cat !== 'all').map((category) => (
                  <SelectItem key={category} value={category}>
                    {category}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
      </div>

      {/* Services Table */}
      <ListFrame>
          {filteredServices.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tr('Service')}</TableHead>
                  <TableHead>{tr('Catégorie')}</TableHead>
                  <TableHead>{tr('Durée')}</TableHead>
                  <TableHead>{tr('Prix')}</TableHead>
                  <TableHead>{tr('Statut')}</TableHead>
                  <TableHead className="text-end">{tr('Actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredServices.map((service) => (
                  <TableRow key={service.id}>
                    <TableCell>
                      <div>
                        <div className="font-medium">{service.name}</div>
                        {service.description && (
                          <div className="text-sm text-muted-foreground mt-1">
                            {service.description}
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {service.category ? (
                        <Badge variant="outline">
                          <Tag className="h-3 w-3 me-1" />
                          {service.category}
                        </Badge>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center text-sm">
                        <Clock className="h-3 w-3 me-1" />
                        {tr('{duration} min', { duration: service.duration })}
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="font-semibold tabular-nums">
                        {formatPrice(service.price)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant={service.is_active ? "default" : "secondary"}>
                        {service.is_active ? tr('Actif') : tr('Inactif')}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-end">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" className="h-10 w-10 p-0" aria-label={tr('Actions pour {name}', { name: service.name })}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {canUpdate && (
                            <DropdownMenuItem onClick={() => openEditDialog(service)}>
                              <Edit2 className="me-2 h-4 w-4" />
                              {tr('Modifier')}
                            </DropdownMenuItem>
                          )}
                          {canDelete && (
                            <DropdownMenuItem
                              onClick={() => deleteService(service)}
                              className="text-destructive"
                            >
                              <Trash2 className="me-2 h-4 w-4" />
                              {tr('Supprimer')}
                            </DropdownMenuItem>
                          )}
                          {!canUpdate && !canDelete && (
                            <DropdownMenuItem disabled>{tr('Lecture seule')}</DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="text-center py-12">
              <Briefcase className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">{tr('Aucun service')}</h3>
              <p className="text-muted-foreground mb-4">
                {searchTerm || selectedCategory !== 'all' 
                  ? tr('Aucun service ne correspond à vos critères de recherche')
                  : tr('Commencez par ajouter votre premier service')
                }
              </p>
              {(!searchTerm && selectedCategory === 'all') && canCreate && (
                <Button onClick={openCreateDialog}>
                  <Plus className="me-2 h-4 w-4" />
                  {tr('Créer un service')}
                </Button>
              )}
            </div>
          )}
      </ListFrame>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingService ? tr('Modifier le service') : tr('Nouveau service')}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="name">{tr('Nom du service *')}</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder={tr('Nom du service')}
                required
              />
            </div>
            
            <div className="grid gap-2">
              <Label htmlFor="description">{tr('Description')}</Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder={tr('Description détaillée du service')}
                rows={3}
              />
            </div>
            
            <div className="grid gap-2">
              <Label htmlFor="category">{tr('Catégorie')}</Label>
              <Input
                id="category"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                placeholder={tr('Coiffure, Soins…')}
                list="service-categories"
                maxLength={40}
              />
              <datalist id="service-categories">{categories.slice(1).map((category) => <option key={category} value={category} />)}</datalist>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="duration">{tr('Durée (min) *')}</Label>
                <Input
                  id="duration"
                  type="number"
                  value={formData.duration}
                  onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                  min="5"
                  max="1440"
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="price">{tr('Prix ({currency}) *', { currency })}</Label>
                <Input
                  id="price"
                  type="text"
                  inputMode="decimal"
                  value={formData.price}
                  onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                  required
                />
              </div>
            </div>
            
            <div data-pg="box" className="flex items-center justify-between gap-4 rounded-lg border px-3 py-3">
              <Label htmlFor="service-active" className="leading-snug">{tr('Proposé à la vente et aux rendez-vous')}</Label>
              <Switch id="service-active" checked={formData.is_active} onCheckedChange={(value) => setFormData({ ...formData, is_active: value })} />
            </div>

            <div className="flex justify-end space-x-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                {tr('Annuler')}
              </Button>
              <Button type="submit" disabled={busy}>
                {editingService ? tr('Enregistrer') : tr('Créer')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
