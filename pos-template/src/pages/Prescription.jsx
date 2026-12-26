import React, { useState, useEffect } from 'react';
import { getCurrencySymbol } from '../utils/currency';
import { Stethoscope, Plus, FileText, User, Calendar, Clock, Search, Filter } from 'lucide-react';
import { PageHeader, StatStrip } from '../components/PageKit';
import { usePermissions } from '../contexts/PermissionsContext';
import { tr, getLocale } from '@/lib/i18n';

const Prescription = () => {
  const { canCreate, canUpdate } = usePermissions('prescription');
  const formatCurrency = (v) => `${(parseFloat(v) || 0).toFixed(2)} ${getCurrencySymbol('TND')}`;
  
  const [prescriptions, setPrescriptions] = useState([
    {
      id: 1,
      patientName: tr('Marie Dubois'),
      patientId: 'P001',
      doctorName: 'Dr. Martin Leblanc',
      doctorId: 'D001',
      prescriptionNumber: 'ORD-2024-001',
      date: '2024-08-17',
      status: 'pending',
      medications: [
        { name: 'Paracétamol 500mg', dosage: tr('1 comprimé 3x/jour'), quantity: 30, price: 8.50 },
        { name: 'Ibuprofène 400mg', dosage: tr('1 comprimé si douleur'), quantity: 20, price: 12.30 }
      ],
      total: 20.80,
      notes: tr('À prendre avec de la nourriture'),
      insurance: 'CPAM',
      insuranceNumber: '1234567890123'
    },
    {
      id: 2,
      patientName: tr('Jean Martin'),
      patientId: 'P002',
      doctorName: 'Dr. Sophie Durand',
      doctorId: 'D002',
      prescriptionNumber: 'ORD-2024-002',
      date: '2024-08-16',
      status: 'completed',
      medications: [
        { name: 'Amoxicilline 1g', dosage: tr('1 comprimé 2x/jour'), quantity: 14, price: 25.90 }
      ],
      total: 25.90,
      notes: tr('Traitement antibiotique - 7 jours'),
      insurance: tr('Mutuelle Santé'),
      insuranceNumber: '9876543210987'
    },
    {
      id: 3,
      patientName: tr('Sophie Laurent'),
      patientId: 'P003',
      doctorName: 'Dr. Pierre Rousseau',
      doctorId: 'D003',
      prescriptionNumber: 'ORD-2024-003',
      date: '2024-08-15',
      status: 'partial',
      medications: [
        { name: 'Vitamine D3', dosage: '1 goutte/jour', quantity: 1, price: 15.60, fulfilled: true },
        { name: 'Calcium 500mg', dosage: tr('1 comprimé/jour'), quantity: 60, price: 18.40, fulfilled: false }
      ],
      total: 34.00,
      notes: tr('Complément alimentaire'),
      insurance: 'CPAM',
      insuranceNumber: '5555666677778'
    }
  ]);

  const [activeTab, setActiveTab] = useState('prescriptions');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [newPrescription, setNewPrescription] = useState({
    patientName: '',
    patientId: '',
    doctorName: '',
    doctorId: '',
    medications: [],
    notes: '',
    insurance: '',
    insuranceNumber: ''
  });
  const [showNewForm, setShowNewForm] = useState(false);

  const statusColors = {
    pending: 'bg-warning-soft text-warning dark:bg-warning dark:text-warning',
    partial: 'bg-primary-soft text-primary-text dark:bg-primary dark:text-primary-text',
    completed: 'bg-success-soft text-success dark:bg-success dark:text-success',
    cancelled: 'bg-destructive-soft text-destructive dark:bg-destructive dark:text-destructive'
  };

  const statusLabels = {
    pending: tr('En attente'),
    partial: tr('Partielle'),
    completed: tr('Terminée'),
    cancelled: tr('Annulée')
  };

  const filteredPrescriptions = prescriptions.filter(prescription => {
    const matchesSearch = 
      prescription.patientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      prescription.doctorName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      prescription.prescriptionNumber.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesStatus = statusFilter === 'all' || prescription.status === statusFilter;
    
    return matchesSearch && matchesStatus;
  });

  const getStats = () => {
    return {
      total: prescriptions.length,
      pending: prescriptions.filter(p => p.status === 'pending').length,
      partial: prescriptions.filter(p => p.status === 'partial').length,
      completed: prescriptions.filter(p => p.status === 'completed').length,
      totalValue: prescriptions.reduce((sum, p) => sum + p.total, 0)
    };
  };

  const handleStatusChange = (prescriptionId, newStatus) => {
    if (!canUpdate) { alert(tr('Action non autorisée : accès en lecture seule sur les ordonnances.')); return; }
    setPrescriptions(prescriptions.map(p =>
      p.id === prescriptionId ? { ...p, status: newStatus } : p
    ));
  };

  const handleMedicationFulfill = (prescriptionId, medicationIndex) => {
    if (!canUpdate) { alert(tr('Action non autorisée : accès en lecture seule sur les ordonnances.')); return; }
    setPrescriptions(prescriptions.map(p => {
      if (p.id === prescriptionId) {
        const updatedMedications = [...p.medications];
        updatedMedications[medicationIndex] = {
          ...updatedMedications[medicationIndex],
          fulfilled: true
        };
        
        const allFulfilled = updatedMedications.every(med => med.fulfilled !== false);
        const anyFulfilled = updatedMedications.some(med => med.fulfilled === true);
        
        return {
          ...p,
          medications: updatedMedications,
          status: allFulfilled ? 'completed' : (anyFulfilled ? 'partial' : 'pending')
        };
      }
      return p;
    }));
  };

  const stats = getStats();

  return (
    <div className="space-y-4">
      <PageHeader title={tr('Ordonnances')} subtitle={tr('Les ordonnances reçues et leur avancement')}>
        {canCreate ? <button type="button" onClick={() => setShowNewForm(true)} className="flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"><Plus className="h-4 w-4" />{' '}{tr('Nouvelle ordonnance')}</button> : null}
      </PageHeader>

      <StatStrip
        items={[
          { label: tr('Total'), value: stats.total },
          { label: tr('En attente'), value: stats.pending, tone: 'warning' },
          { label: tr('Partielles'), value: stats.partial },
          { label: tr('Terminées'), value: stats.completed, tone: 'success' },
          { label: tr('Valeur totale'), value: formatCurrency(stats.totalValue) },
        ]}
      />

      {/* Filters */}
      <div className="flex gap-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute start-3 top-1/2 transform -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder={tr('Rechercher par patient, médecin ou numéro d\'ordonnance...')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-11 ps-10 pe-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
        >
          <option value="all">{tr('Tous les statuts')}</option>
          <option value="pending">{tr('En attente')}</option>
          <option value="partial">{tr('Partielles')}</option>
          <option value="completed">{tr('Terminées')}</option>
          <option value="cancelled">{tr('Annulées')}</option>
        </select>
      </div>

      {/* New Prescription Form Modal */}
      {showNewForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card border border-border rounded-xl p-5 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-semibold mb-4">{tr('Nouvelle Ordonnance')}</h3>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder={tr('Nom du patient')}
                  value={newPrescription.patientName}
                  onChange={(e) => setNewPrescription({...newPrescription, patientName: e.target.value})}
                  className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                />
                <input
                  type="text"
                  placeholder={tr('ID Patient')}
                  value={newPrescription.patientId}
                  onChange={(e) => setNewPrescription({...newPrescription, patientId: e.target.value})}
                  className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder={tr('Nom du médecin')}
                  value={newPrescription.doctorName}
                  onChange={(e) => setNewPrescription({...newPrescription, doctorName: e.target.value})}
                  className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                />
                <input
                  type="text"
                  placeholder={tr('ID Médecin')}
                  value={newPrescription.doctorId}
                  onChange={(e) => setNewPrescription({...newPrescription, doctorId: e.target.value})}
                  className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder={tr('Assurance')}
                  value={newPrescription.insurance}
                  onChange={(e) => setNewPrescription({...newPrescription, insurance: e.target.value})}
                  className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                />
                <input
                  type="text"
                  placeholder={tr('Numéro d\'assurance')}
                  value={newPrescription.insuranceNumber}
                  onChange={(e) => setNewPrescription({...newPrescription, insuranceNumber: e.target.value})}
                  className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                />
              </div>
              <textarea
                placeholder={tr('Notes médicales')}
                value={newPrescription.notes}
                onChange={(e) => setNewPrescription({...newPrescription, notes: e.target.value})}
                className="w-full h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                rows="3"
              />
              <div className="flex gap-2 pt-4">
                <button
                  onClick={() => {
                    // Create prescription logic here
                    setShowNewForm(false);
                  }}
                  disabled={!newPrescription.patientName || !newPrescription.doctorName}
                  className="flex-1 px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 disabled:opacity-50"
                >
                  {tr('Créer l\'Ordonnance')}
                </button>
                <button
                  onClick={() => setShowNewForm(false)}
                  className="flex-1 px-4 py-2 bg-muted text-muted-foreground rounded-md hover:bg-muted/80"
                >
                  {tr('Annuler')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Prescriptions List */}
      <div className="space-y-4">
        {filteredPrescriptions.map((prescription) => (
          <div key={prescription.id} className="bg-card border border-border rounded-xl p-5">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h4 className="font-semibold text-foreground flex items-center gap-2">
                  <FileText className="w-5 h-5" />
                  {prescription.prescriptionNumber}
                </h4>
                <p className="text-sm text-muted-foreground">
                  {new Date(prescription.date).toLocaleDateString(getLocale())}
                </p>
              </div>
              <span className={`px-3 py-1 rounded-full text-sm ${statusColors[prescription.status]}`}>
                {statusLabels[prescription.status]}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <div className="flex items-center gap-2 text-sm mb-2">
                  <User className="w-4 h-4 text-muted-foreground" />
                  <span className="font-medium">{tr('Patient:')}</span>
                  <span>{prescription.patientName} ({prescription.patientId})</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <Stethoscope className="w-4 h-4 text-muted-foreground" />
                  <span className="font-medium">{tr('Médecin:')}</span>
                  <span>{prescription.doctorName} ({prescription.doctorId})</span>
                </div>
              </div>
              <div>
                <div className="text-sm mb-2">
                  <span className="font-medium text-muted-foreground">{tr('Assurance:')}</span>
                  <span className="ms-2">{prescription.insurance}</span>
                </div>
                <div className="text-sm">
                  <span className="font-medium text-muted-foreground">{tr('N° Assurance:')}</span>
                  <span className="ms-2 font-mono">{prescription.insuranceNumber}</span>
                </div>
              </div>
            </div>

            {/* Medications */}
            <div className="border-t border-border pt-4 mb-4">
              <h5 className="font-medium mb-3">{tr('Médicaments prescrits:')}</h5>
              <div className="space-y-2">
                {prescription.medications.map((medication, index) => (
                  <div key={index} className="flex justify-between items-center p-3 bg-muted/30 rounded-lg">
                    <div className="flex-1">
                      <p className="font-medium text-foreground">{medication.name}</p>
                      <p className="text-sm text-muted-foreground">{medication.dosage}</p>
                      <p className="text-sm text-muted-foreground">{tr('Quantité: {quantity}', { quantity: medication.quantity })}</p>
                    </div>
                    <div className="text-end">
                      <p className="font-medium text-foreground">{formatCurrency(medication.price)}</p>
                      {prescription.status !== 'completed' && (
                        <button
                          onClick={() => handleMedicationFulfill(prescription.id, index)}
                          disabled={medication.fulfilled}
                          className={`mt-1 px-3 py-1 rounded text-xs ${
                            medication.fulfilled
                              ? 'bg-success-soft text-success dark:bg-success dark:text-success'
                              : 'bg-primary text-primary-foreground hover:bg-primary/90'
                          }`}
                        >
                          {medication.fulfilled ? tr('Délivré') : tr('Délivrer')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {prescription.notes && (
              <div className="bg-muted/50 rounded p-3 mb-4">
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium">{tr('Notes:')}</span> {prescription.notes}
                </p>
              </div>
            )}

            <div className="flex justify-between items-center pt-4 border-t border-border">
              <div className="text-lg font-semibold text-foreground">
                {tr('Total: {v}', { v: formatCurrency(prescription.total) })}
              </div>
              {prescription.status === 'pending' && (
                <div className="flex gap-2">
                  <button
                    onClick={() => handleStatusChange(prescription.id, 'completed')}
                    className="px-4 py-2 bg-success text-success-foreground rounded-md hover:bg-success/90 text-sm"
                  >
                    {tr('Marquer Terminée')}
                  </button>
                  <button
                    onClick={() => handleStatusChange(prescription.id, 'cancelled')}
                    className="px-4 py-2 bg-destructive text-destructive-foreground rounded-md hover:bg-destructive/90 text-sm"
                  >
                    {tr('Annuler')}
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {filteredPrescriptions.length === 0 && (
        <div className="text-center py-12">
          <Stethoscope className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">{tr('Aucune ordonnance trouvée')}</p>
        </div>
      )}
    </div>
  );
};

export default Prescription;
