import React, { useState, useEffect } from 'react';
import { Gift, CreditCard, Plus, Check, X, DollarSign, Users, Calendar, BarChart3 } from 'lucide-react';
import { PageHeader, PageTabs, StatStrip } from '../components/PageKit';
import { getCurrencySymbol } from '../utils/currency';
import { usePermissions } from '../contexts/PermissionsContext';
import { figures, tr, getLocale } from '@/lib/i18n';

const GiftCards = () => {
  const { canCreate, canUpdate } = usePermissions('gift_cards');
  const formatCurrency = (amount) => {
    const val = parseFloat(amount) || 0;
    return figures(`${val.toFixed(2)} ${getCurrencySymbol('TND')}`);
  };
  
  const [giftCards, setGiftCards] = useState([
    {
      id: 1,
      code: 'GIFT-2024-001',
      initialValue: 50.00,
      currentValue: 32.50,
      status: 'active',
      purchaseDate: '2024-08-01',
      expiryDate: '2025-08-01',
      purchaser: tr('Marie Dubois'),
      purchaserEmail: 'marie.dubois@email.com',
      recipient: tr('Sophie Martin'),
      recipientEmail: 'sophie.martin@email.com',
      message: tr('Joyeux anniversaire !'),
      lastUsed: '2024-08-15'
    },
    {
      id: 2,
      code: 'GIFT-2024-002',
      initialValue: 25.00,
      currentValue: 25.00,
      status: 'active',
      purchaseDate: '2024-08-10',
      expiryDate: '2025-08-10',
      purchaser: tr('Jean Dupont'),
      purchaserEmail: 'jean.dupont@email.com',
      recipient: tr('Lisa Dupont'),
      recipientEmail: 'lisa.dupont@email.com',
      message: tr('Pour te faire plaisir'),
      lastUsed: null
    },
    {
      id: 3,
      code: 'GIFT-2024-003',
      initialValue: 100.00,
      currentValue: 0.00,
      status: 'used',
      purchaseDate: '2024-07-20',
      expiryDate: '2025-07-20',
      purchaser: tr('Pierre Lambert'),
      purchaserEmail: 'pierre.lambert@email.com',
      recipient: tr('Anna Lambert'),
      recipientEmail: 'anna.lambert@email.com',
      message: tr('Bon shopping !'),
      lastUsed: '2024-08-12'
    }
  ]);

  const [transactions, setTransactions] = useState([
    {
      id: 1,
      giftCardId: 1,
      type: 'purchase',
      amount: 50.00,
      date: '2024-08-01',
      description: tr('Achat carte cadeau')
    },
    {
      id: 2,
      giftCardId: 1,
      type: 'redeem',
      amount: -17.50,
      date: '2024-08-15',
      description: 'Utilisation - Commande #123'
    },
    {
      id: 3,
      giftCardId: 2,
      type: 'purchase',
      amount: 25.00,
      date: '2024-08-10',
      description: tr('Achat carte cadeau')
    },
    {
      id: 4,
      giftCardId: 3,
      type: 'purchase',
      amount: 100.00,
      date: '2024-07-20',
      description: tr('Achat carte cadeau')
    },
    {
      id: 5,
      giftCardId: 3,
      type: 'redeem',
      amount: -100.00,
      date: '2024-08-12',
      description: tr('Utilisation complète')
    }
  ]);

  const [activeTab, setActiveTab] = useState('cards');
  const [newCard, setNewCard] = useState({
    value: '',
    purchaser: '',
    purchaserEmail: '',
    recipient: '',
    recipientEmail: '',
    message: '',
    expiryMonths: 12
  });
  const [showNewCardForm, setShowNewCardForm] = useState(false);
  const [searchCode, setSearchCode] = useState('');

  const statusColors = {
    active: 'bg-success-soft text-success dark:bg-success dark:text-success',
    used: 'bg-muted text-foreground dark:bg-foreground dark:text-muted-foreground',
    expired: 'bg-destructive-soft text-destructive dark:bg-destructive dark:text-destructive'
  };

  const statusLabels = {
    active: tr('Active'),
    used: tr('Utilisée'),
    expired: tr('Expirée')
  };

  const generateGiftCardCode = () => {
    const prefix = 'GIFT';
    const year = new Date().getFullYear();
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `${prefix}-${year}-${random}`;
  };

  const handleCreateGiftCard = () => {
    if (!canCreate) { alert(tr('Action non autorisée : accès en lecture seule sur les cartes cadeaux.')); return; }
    const expiryDate = new Date();
    expiryDate.setMonth(expiryDate.getMonth() + parseInt(newCard.expiryMonths));
    
    const card = {
      id: Date.now(),
      code: generateGiftCardCode(),
      initialValue: parseFloat(newCard.value),
      currentValue: parseFloat(newCard.value),
      status: 'active',
      purchaseDate: new Date().toISOString().split('T')[0],
      expiryDate: expiryDate.toISOString().split('T')[0],
      purchaser: newCard.purchaser,
      purchaserEmail: newCard.purchaserEmail,
      recipient: newCard.recipient,
      recipientEmail: newCard.recipientEmail,
      message: newCard.message,
      lastUsed: null
    };

    const transaction = {
      id: Date.now() + 1,
      giftCardId: card.id,
      type: 'purchase',
      amount: parseFloat(newCard.value),
      date: new Date().toISOString().split('T')[0],
      description: tr('Achat carte cadeau')
    };

    setGiftCards([...giftCards, card]);
    setTransactions([...transactions, transaction]);
    setNewCard({
      value: '',
      purchaser: '',
      purchaserEmail: '',
      recipient: '',
      recipientEmail: '',
      message: '',
      expiryMonths: 12
    });
    setShowNewCardForm(false);
  };

  const handleRedeemCard = (cardId, amount) => {
    if (!canUpdate) { alert(tr('Action non autorisée : accès en lecture seule sur les cartes cadeaux.')); return; }
    const card = giftCards.find(c => c.id === cardId);
    if (!card || card.currentValue < amount) return;

    setGiftCards(cards =>
      cards.map(c =>
        c.id === cardId
          ? {
              ...c,
              currentValue: c.currentValue - amount,
              status: c.currentValue - amount <= 0 ? 'used' : 'active',
              lastUsed: new Date().toISOString().split('T')[0]
            }
          : c
      )
    );

    const transaction = {
      id: Date.now(),
      giftCardId: cardId,
      type: 'redeem',
      amount: -amount,
      date: new Date().toISOString().split('T')[0],
      description: `Utilisation - ${formatCurrency(amount)}`
    };

    setTransactions([...transactions, transaction]);
  };

  const getStats = () => {
    const totalValue = giftCards.reduce((sum, card) => sum + card.initialValue, 0);
    const remainingValue = giftCards.reduce((sum, card) => sum + card.currentValue, 0);
    const activeCards = giftCards.filter(card => card.status === 'active').length;
    const usedCards = giftCards.filter(card => card.status === 'used').length;

    return {
      totalCards: giftCards.length,
      activeCards,
      usedCards,
      totalValue,
      remainingValue,
      redemptionRate: totalValue ? (((totalValue - remainingValue) / totalValue) * 100).toFixed(1) : 0
    };
  };

  const filteredCards = giftCards.filter(card =>
    card.code.toLowerCase().includes(searchCode.toLowerCase()) ||
    card.purchaser.toLowerCase().includes(searchCode.toLowerCase()) ||
    card.recipient.toLowerCase().includes(searchCode.toLowerCase())
  );

  const stats = getStats();

  return (
    <div className="space-y-4">
      <PageHeader title={tr('Cartes cadeaux')} subtitle={tr('Les cartes vendues et ce qu’il reste dessus')}>
        {canCreate ? <button type="button" onClick={() => setShowNewCardForm(true)} className="flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"><Plus className="h-4 w-4" />{' '}{tr('Nouvelle carte')}</button> : null}
      </PageHeader>

      <StatStrip
        items={[
          { label: tr('Cartes'), value: stats.totalCards },
          { label: tr('Cartes actives'), value: stats.activeCards },
          { label: tr('Valeur restante'), value: formatCurrency(stats.remainingValue) },
          { label: tr('Déjà utilisé'), value: `${stats.redemptionRate}%` },
        ]}
      />

      <PageTabs
        value={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'cards', label: tr('Cartes Cadeaux'), icon: Gift },
          { id: 'transactions', label: tr('Transactions'), icon: CreditCard },
        ]}
      />

      {/* New Gift Card Form Modal */}
      {showNewCardForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card border border-border rounded-xl p-5 w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-semibold mb-4">{tr('Nouvelle Carte Cadeau')}</h3>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="number"
                  step="0.01"
                  placeholder={tr('Valeur ({v})', { v: getCurrencySymbol('TND') })}
                  value={newCard.value}
                  onChange={(e) => setNewCard({...newCard, value: e.target.value})}
                  className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                />
                <select
                  value={newCard.expiryMonths}
                  onChange={(e) => setNewCard({...newCard, expiryMonths: e.target.value})}
                  className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                >
                  <option value={6}>{tr('6 mois')}</option>
                  <option value={12}>{tr('12 mois')}</option>
                  <option value={24}>{tr('24 mois')}</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder={tr('Nom acheteur')}
                  value={newCard.purchaser}
                  onChange={(e) => setNewCard({...newCard, purchaser: e.target.value})}
                  className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                />
                <input
                  type="email"
                  placeholder={tr('Email acheteur')}
                  value={newCard.purchaserEmail}
                  onChange={(e) => setNewCard({...newCard, purchaserEmail: e.target.value})}
                  className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder={tr('Nom bénéficiaire')}
                  value={newCard.recipient}
                  onChange={(e) => setNewCard({...newCard, recipient: e.target.value})}
                  className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                />
                <input
                  type="email"
                  placeholder={tr('Email bénéficiaire')}
                  value={newCard.recipientEmail}
                  onChange={(e) => setNewCard({...newCard, recipientEmail: e.target.value})}
                  className="h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                />
              </div>
              <textarea
                placeholder={tr('Message personnalisé')}
                value={newCard.message}
                onChange={(e) => setNewCard({...newCard, message: e.target.value})}
                className="w-full h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                rows="3"
              />
              <div className="flex gap-2 pt-4">
                <button
                  onClick={handleCreateGiftCard}
                  disabled={!newCard.value || !newCard.purchaser || !newCard.recipient}
                  className="flex-1 px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 disabled:opacity-50"
                >
                  {tr('Créer la Carte')}
                </button>
                <button
                  onClick={() => setShowNewCardForm(false)}
                  className="flex-1 px-4 py-2 bg-muted text-muted-foreground rounded-md hover:bg-muted/80"
                >
                  {tr('Annuler')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Gift Cards Tab */}
      {activeTab === 'cards' && (
        <div className="space-y-6">
          {/* Search */}
          <div className="flex gap-4">
            <input
              type="text"
              placeholder={tr('Rechercher par code, acheteur ou bénéficiaire...')}
              value={searchCode}
              onChange={(e) => setSearchCode(e.target.value)}
              className="flex-1 h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background"
            />
          </div>

          {/* Cards Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredCards.map((card) => (
              <div key={card.id} className="bg-card border border-border rounded-xl p-5">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h4 className="font-semibold text-foreground font-mono">{card.code}</h4>
                    <span className={`px-2 py-1 rounded-full text-xs ${statusColors[card.status]}`}>
                      {statusLabels[card.status]}
                    </span>
                  </div>
                  <div className="text-end">
                    <p className="text-2xl font-bold text-foreground">{formatCurrency(card.currentValue)}</p>
                    <p className="text-sm text-muted-foreground">{tr('sur {v}', { v: formatCurrency(card.initialValue) })}</p>
                  </div>
                </div>

                <div className="space-y-2 mb-4">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{tr('De:')}</span>
                    <span className="text-foreground">{card.purchaser}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{tr('Pour:')}</span>
                    <span className="text-foreground">{card.recipient}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{tr('Expire le:')}</span>
                    <span className="text-foreground">{new Date(card.expiryDate).toLocaleDateString(getLocale())}</span>
                  </div>
                  {card.lastUsed && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{tr('Dernière utilisation:')}</span>
                      <span className="text-foreground">{new Date(card.lastUsed).toLocaleDateString(getLocale())}</span>
                    </div>
                  )}
                </div>

                {card.message && (
                  <div className="bg-muted/50 rounded p-3 mb-4">
                    <p className="text-sm italic text-muted-foreground">"{card.message}"</p>
                  </div>
                )}

                {card.status === 'active' && card.currentValue > 0 && (
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.01"
                      max={card.currentValue}
                      placeholder={tr('Montant à débiter')}
                      className="flex-1 h-11 px-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-background text-sm"
                      onKeyPress={(e) => {
                        if (e.key === 'Enter') {
                          const amount = parseFloat(e.target.value);
                          if (amount > 0 && amount <= card.currentValue) {
                            handleRedeemCard(card.id, amount);
                            e.target.value = '';
                          }
                        }
                      }}
                    />
                    <button
                      onClick={(e) => {
                        const input = e.target.parentElement.querySelector('input');
                        const amount = parseFloat(input.value);
                        if (amount > 0 && amount <= card.currentValue) {
                          handleRedeemCard(card.id, amount);
                          input.value = '';
                        }
                      }}
                      className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 text-sm"
                    >
                      {tr('Utiliser')}
                    </button>
                  </div>
                )}
              </div>
            ))}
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
                      {tr('Date')}
                    </th>
                    <th className="px-6 py-3 text-start text-sm font-medium text-muted-foreground">
                      {tr('Code Carte')}
                    </th>
                    <th className="px-6 py-3 text-start text-sm font-medium text-muted-foreground">
                      {tr('Type')}
                    </th>
                    <th className="px-6 py-3 text-start text-sm font-medium text-muted-foreground">
                      {tr('Montant')}
                    </th>
                    <th className="px-6 py-3 text-start text-sm font-medium text-muted-foreground">
                      {tr('Description')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {transactions.map((transaction) => {
                    const card = giftCards.find(c => c.id === transaction.giftCardId);
                    return (
                      <tr key={transaction.id} className="hover:bg-muted/50">
                        <td className="px-6 py-4 text-sm text-foreground">
                          {new Date(transaction.date).toLocaleDateString(getLocale())}
                        </td>
                        <td className="px-6 py-4 text-sm font-mono text-foreground">
                          {card?.code || 'N/A'}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 rounded-full text-xs ${
                            transaction.type === 'purchase' 
                              ? 'bg-success-soft text-success dark:bg-success dark:text-success'
                              : 'bg-primary-soft text-primary-text dark:bg-primary dark:text-primary-text'
                          }`}>
                            {transaction.type === 'purchase' ? tr('Achat') : tr('Utilisation')}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm font-medium">
                          <span className={transaction.amount >= 0 ? 'text-success' : 'text-destructive'}>
                            {figures(`${transaction.amount >= 0 ? '+' : ''}${formatCurrency(transaction.amount)}`)}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm text-muted-foreground">
                          {transaction.description}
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

export default GiftCards;
