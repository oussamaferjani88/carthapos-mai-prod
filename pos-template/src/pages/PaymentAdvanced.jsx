import React, { useState, useEffect } from 'react';
import { getCurrencySymbol } from '../utils/currency';
import { CreditCard, Plus, Smartphone, Wifi, CheckCircle, XCircle, Clock, DollarSign } from 'lucide-react';
import { PageHeader, PageTabs, StatStrip } from '../components/PageKit';
import { tr, getLocale } from '@/lib/i18n';

const PaymentAdvanced = () => {
  const formatCurrency = (v) => `${(parseFloat(v) || 0).toFixed(2)} ${getCurrencySymbol('TND')}`;
  
  const [paymentMethods, setPaymentMethods] = useState([
    {
      id: 1,
      name: tr('Terminal CB'),
      type: 'card',
      provider: tr('Ingenico'),
      status: 'connected',
      lastTransaction: '2024-08-17 14:30',
      dailyTotal: 1250.50,
      enabled: true
    },
    {
      id: 2,
      name: 'PayPal',
      type: 'digital',
      provider: 'PayPal',
      status: 'connected',
      lastTransaction: '2024-08-17 13:45',
      dailyTotal: 340.00,
      enabled: true
    },
    {
      id: 3,
      name: 'Apple Pay',
      type: 'contactless',
      provider: tr('Apple'),
      status: 'connected',
      lastTransaction: '2024-08-17 14:15',
      dailyTotal: 89.50,
      enabled: true
    },
    {
      id: 4,
      name: 'Google Pay',
      type: 'contactless',
      provider: tr('Google'),
      status: 'disconnected',
      lastTransaction: null,
      dailyTotal: 0,
      enabled: false
    }
  ]);

  const [transactions, setTransactions] = useState([
    {
      id: 1,
      amount: 25.50,
      method: 'Terminal CB',
      type: 'card',
      status: 'completed',
      timestamp: '2024-08-17 14:30:15',
      reference: 'TXN-001-2024',
      customer: tr('Marie D.')
    },
    {
      id: 2,
      amount: 18.90,
      method: 'Apple Pay',
      type: 'contactless',
      status: 'completed',
      timestamp: '2024-08-17 14:15:32',
      reference: 'TXN-002-2024',
      customer: tr('Jean M.')
    },
    {
      id: 3,
      amount: 45.00,
      method: 'PayPal',
      type: 'digital',
      status: 'pending',
      timestamp: '2024-08-17 13:45:28',
      reference: 'TXN-003-2024',
      customer: tr('Sophie L.')
    },
    {
      id: 4,
      amount: 12.30,
      method: 'Terminal CB',
      type: 'card',
      status: 'failed',
      timestamp: '2024-08-17 13:20:11',
      reference: 'TXN-004-2024',
      customer: tr('Pierre B.')
    }
  ]);

  const [activeTab, setActiveTab] = useState('overview');

  const statusColors = {
    connected: 'bg-success-soft text-success dark:bg-success dark:text-success',
    disconnected: 'bg-destructive-soft text-destructive dark:bg-destructive dark:text-destructive',
    pending: 'bg-warning-soft text-warning dark:bg-warning dark:text-warning'
  };

  const transactionStatusColors = {
    completed: 'bg-success-soft text-success dark:bg-success dark:text-success',
    pending: 'bg-warning-soft text-warning dark:bg-warning dark:text-warning',
    failed: 'bg-destructive-soft text-destructive dark:bg-destructive dark:text-destructive'
  };

  const typeIcons = {
    card: CreditCard,
    contactless: Wifi,
    digital: Smartphone
  };

  const getTotalStats = () => {
    const total = paymentMethods.reduce((sum, method) => sum + method.dailyTotal, 0);
    const completed = transactions.filter(t => t.status === 'completed').length;
    const pending = transactions.filter(t => t.status === 'pending').length;
    const failed = transactions.filter(t => t.status === 'failed').length;
    
    return {
      dailyTotal: total,
      totalTransactions: transactions.length,
      completedTransactions: completed,
      pendingTransactions: pending,
      failedTransactions: failed,
      successRate: transactions.length ? ((completed / transactions.length) * 100).toFixed(1) : 0
    };
  };

  const handleToggleMethod = (methodId) => {
    setPaymentMethods(methods => 
      methods.map(method => 
        method.id === methodId 
          ? { ...method, enabled: !method.enabled }
          : method
      )
    );
  };

  const handleRefreshConnection = (methodId) => {
    setPaymentMethods(methods => 
      methods.map(method => 
        method.id === methodId 
          ? { ...method, status: 'connected' }
          : method
      )
    );
  };

  const stats = getTotalStats();

  return (
    <div className="space-y-4">
      <PageHeader title={tr('Paiements')} subtitle={tr('Les moyens de paiement et leurs transactions')} />

      <StatStrip
        items={[
          { label: tr('Aujourd\'hui'), value: formatCurrency(stats.dailyTotal) },
          { label: tr('Transactions'), value: stats.totalTransactions },
          { label: tr('Paiements acceptés'), value: `${stats.successRate}%` },
          { label: tr('En attente'), value: stats.pendingTransactions },
        ]}
      />

      <PageTabs
        value={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'overview', label: tr('Méthodes de Paiement'), icon: CreditCard },
          { id: 'transactions', label: tr('Transactions'), icon: Clock },
        ]}
      />

      {/* Payment Methods Tab */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {paymentMethods.map((method) => {
              const IconComponent = typeIcons[method.type] || CreditCard;
              return (
                <div key={method.id} className="bg-card border border-border rounded-xl p-5">
                  <div className="flex justify-between items-start mb-4">
                    <div className="flex items-center gap-3">
                      <div className="p-3 bg-primary/10 rounded-lg">
                        <IconComponent className="w-6 h-6 text-primary" />
                      </div>
                      <div>
                        <h4 className="font-semibold text-foreground">{method.name}</h4>
                        <p className="text-sm text-muted-foreground">{method.provider}</p>
                      </div>
                    </div>
                    <span className={`px-2 py-1 rounded-full text-xs ${statusColors[method.status]}`}>
                      {method.status === 'connected' ? tr('Connecté') : tr('Déconnecté')}
                    </span>
                  </div>

                  <div className="space-y-2 mb-4">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{tr('Total journalier:')}</span>
                      <span className="font-medium text-foreground">{formatCurrency(method.dailyTotal)}</span>
                    </div>
                    {method.lastTransaction && (
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">{tr('Dernière transaction:')}</span>
                        <span className="text-foreground">{new Date(method.lastTransaction).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => handleToggleMethod(method.id)}
                      className={`flex-1 px-3 py-2 rounded-md text-sm font-medium ${
                        method.enabled
                          ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                          : 'bg-success text-success-foreground hover:bg-success/90'
                      }`}
                    >
                      {method.enabled ? tr('Désactiver') : tr('Activer')}
                    </button>
                    {method.status === 'disconnected' && (
                      <button
                        onClick={() => handleRefreshConnection(method.id)}
                        className="px-3 py-2 bg-primary text-primary-foreground rounded-md text-sm hover:bg-primary/90"
                      >
                        {tr('Reconnecter')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add New Payment Method */}
          <div className="bg-card border border-border rounded-xl p-5">
            <h3 className="text-lg font-semibold mb-4">{tr('Ajouter une Méthode de Paiement')}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <button className="p-4 border border-dashed border-border rounded-lg hover:border-primary hover:bg-primary/5 transition-colors">
                <CreditCard className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">{tr('Terminal CB')}</p>
              </button>
              <button className="p-4 border border-dashed border-border rounded-lg hover:border-primary hover:bg-primary/5 transition-colors">
                <Wifi className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">{tr('Sans Contact')}</p>
              </button>
              <button className="p-4 border border-dashed border-border rounded-lg hover:border-primary hover:bg-primary/5 transition-colors">
                <Smartphone className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">{tr('Paiement Mobile')}</p>
              </button>
              <button className="p-4 border border-dashed border-border rounded-lg hover:border-primary hover:bg-primary/5 transition-colors">
                <Plus className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">{tr('Autre')}</p>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transactions Tab */}
      {activeTab === 'transactions' && (
        <div className="space-y-6">
          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-6 py-3 text-start text-sm font-medium text-muted-foreground">
                      {tr('Référence')}
                    </th>
                    <th className="px-6 py-3 text-start text-sm font-medium text-muted-foreground">
                      {tr('Client')}
                    </th>
                    <th className="px-6 py-3 text-start text-sm font-medium text-muted-foreground">
                      {tr('Montant')}
                    </th>
                    <th className="px-6 py-3 text-start text-sm font-medium text-muted-foreground">
                      {tr('Méthode')}
                    </th>
                    <th className="px-6 py-3 text-start text-sm font-medium text-muted-foreground">
                      {tr('Statut')}
                    </th>
                    <th className="px-6 py-3 text-start text-sm font-medium text-muted-foreground">
                      {tr('Heure')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {transactions.map((transaction) => {
                    const IconComponent = typeIcons[transaction.type] || CreditCard;
                    return (
                      <tr key={transaction.id} className="hover:bg-muted/50">
                        <td className="px-6 py-4 text-sm font-medium text-foreground">
                          {transaction.reference}
                        </td>
                        <td className="px-6 py-4 text-sm text-foreground">
                          {transaction.customer}
                        </td>
                        <td className="px-6 py-4 text-sm font-medium text-foreground">
                          {formatCurrency(transaction.amount)}
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <IconComponent className="w-4 h-4 text-muted-foreground" />
                            <span className="text-sm text-foreground">{transaction.method}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-1 rounded-full text-xs ${transactionStatusColors[transaction.status]}`}>
                              {transaction.status === 'completed' && <CheckCircle className="w-3 h-3 inline me-1" />}
                              {transaction.status === 'pending' && <Clock className="w-3 h-3 inline me-1" />}
                              {transaction.status === 'failed' && <XCircle className="w-3 h-3 inline me-1" />}
                              {transaction.status === 'completed' ? tr('Terminé') : 
                               transaction.status === 'pending' ? tr('En attente') : tr('Échoué')}
                            </span>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm text-muted-foreground">
                          {new Date(transaction.timestamp).toLocaleString(getLocale())}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaymentAdvanced;
