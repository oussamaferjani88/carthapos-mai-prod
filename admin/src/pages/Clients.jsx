import { useState, useEffect } from "react";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Badge } from "../components/ui/badge";
import PageHeader from "../components/shared/PageHeader";
import { Plus, Edit, Trash2, Mail, Phone, MapPin, Users, Send, Copy } from "lucide-react";
import { clientsApi } from "../lib/api";
import toast from "react-hot-toast";

export default function Clients() {
  // Deletion: the admin types the client's name; the server revokes licences, disables the
  // account and purges everything after the retention period.
  const [deleting, setDeleting] = useState(null);
  const [confirmName, setConfirmName] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  // Invitation link of a client created by an admin (no account yet).
  const [invite, setInvite] = useState(null);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
  });

  useEffect(() => {
    loadClients();
  }, []);

  const loadClients = async () => {
    try {
      setLoading(true);
      const response = await clientsApi.getAll();
      setClients(response.data);
    } catch (error) {
      console.error("Error loading clients:", error);
      toast.error("Erreur lors du chargement des clients");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name || !formData.email) {
      toast.error("Le nom et l'email sont obligatoires");
      return;
    }

    try {
      if (editingClient) {
        await clientsApi.update(editingClient.id, formData);
        toast.success("Client mis à jour avec succès");
      } else {
        await clientsApi.create(formData);
        toast.success("Client créé avec succès");
      }

      setDialogOpen(false);
      setEditingClient(null);
      setFormData({ name: "", email: "", phone: "", address: "" });
      loadClients();
    } catch (error) {
      console.error("Error saving client:", error);
      toast.error(
        error.response?.data?.error || "Erreur lors de la sauvegarde",
      );
    }
  };

  const handleEdit = (client) => {
    setEditingClient(client);
    setFormData({
      name: client.name,
      email: client.email,
      phone: client.phone || "",
      address: client.address || "",
    });
    setDialogOpen(true);
  };

  const openDelete = (client) => {
    setConfirmName("");
    setDeleting(client);
  };

  const handleDelete = async (e) => {
    e.preventDefault();
    setDeleteBusy(true);
    try {
      await clientsApi.delete(deleting.id, confirmName.trim());
      toast.success("Client supprimé");
      setDeleting(null);
      loadClients();
    } catch (error) {
      console.error("Error deleting client:", error);
      toast.error(
        error.response?.status === 400
          ? "Le nom saisi ne correspond pas au client."
          : "Le client n'a pas été supprimé.",
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleInvite = async (client) => {
    try {
      const { data } = await clientsApi.invite(client.id);
      setInvite({ client, url: data.inviteUrl, emailed: data.emailed });
    } catch (error) {
      console.error("Error inviting client:", error);
      toast.error(
        error.response?.status === 409
          ? "Ce client a déjà un compte."
          : "L'invitation n'a pas été créée.",
      );
    }
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(invite.url);
      toast.success("Lien copié");
    } catch {
      toast.error("Copiez le lien à la main.");
    }
  };

  const openCreateDialog = () => {
    setEditingClient(null);
    setFormData({ name: "", email: "", phone: "", address: "" });
    setDialogOpen(true);
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Clients"
          description="Gérez vos clients et leurs informations"
        />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardHeader>
                <div className="h-4 bg-muted rounded w-3/4"></div>
                <div className="h-3 bg-muted rounded w-1/2"></div>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <div className="h-3 bg-muted rounded"></div>
                  <div className="h-3 bg-muted rounded w-2/3"></div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Clients"
        description="Gérez vos clients et leurs informations"
        actions={
          <Button size="sm" onClick={openCreateDialog}>
            <Plus className="mr-2 h-4 w-4" />
            Nouveau client
          </Button>
        }
      />

      {clients.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Users className="mx-auto mb-4 h-10 w-10 text-muted-foreground" />
            <h3 className="mb-2 text-base font-medium">Aucun client</h3>
            <p className="mb-4 text-sm text-muted-foreground">
              Commencez par créer votre premier client
            </p>
            <Button size="sm" onClick={openCreateDialog}>
              <Plus className="mr-2 h-4 w-4" />
              Créer un client
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {clients.map((client) => (
            <Card
              key={client.id}
              className="transition-colors hover:bg-accent/30"
            >
              <CardHeader className="flex flex-row items-start justify-between">
                <div>
                  <CardTitle>{client.name}</CardTitle>
                  <CardDescription className="mt-1 flex items-center">
                    <Mail className="mr-1 h-3 w-3" />
                    {client.email}
                  </CardDescription>
                </div>
                <Badge variant="neutral">
                  {client.licenses?.length || 0} licence(s)
                </Badge>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 text-sm">
                  {client.phone && (
                    <div className="flex items-center text-muted-foreground">
                      <Phone className="mr-2 h-3 w-3" />
                      {client.phone}
                    </div>
                  )}
                  {client.address && (
                    <div className="flex items-center text-muted-foreground">
                      <MapPin className="mr-2 h-3 w-3" />
                      {client.address}
                    </div>
                  )}
                  <div className="font-mono text-xs text-muted-foreground">
                    ID: {client.id}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Créé le{" "}
                    {new Date(client.createdAt).toLocaleDateString("fr-FR")}
                  </div>
                </div>

                <div className="mt-4 flex justify-end space-x-2">
                  {!client.userId && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleInvite(client)}
                    >
                      <Send className="mr-1.5 h-3 w-3" />
                      Inviter
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Modifier ${client.name}`}
                    onClick={() => handleEdit(client)}
                  >
                    <Edit className="h-3 w-3" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Supprimer ${client.name}`}
                    onClick={() => openDelete(client)}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Dialog pour créer/modifier un client */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>
              {editingClient ? "Modifier le client" : "Nouveau client"}
            </DialogTitle>
            <DialogDescription>
              {editingClient
                ? "Modifiez les informations du client"
                : "Créez un nouveau client pour le système POS"}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit}>
            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="name">Nom *</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  placeholder="Nom du client ou de l'entreprise"
                  required
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="email">Email *</Label>
                <Input
                  id="email"
                  type="email"
                  value={formData.email}
                  onChange={(e) =>
                    setFormData({ ...formData, email: e.target.value })
                  }
                  placeholder="email@exemple.com"
                  required
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="phone">Téléphone</Label>
                <Input
                  id="phone"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: e.target.value })
                  }
                  placeholder="+216 20 123 456"
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="address">Adresse</Label>
                <Input
                  id="address"
                  value={formData.address}
                  onChange={(e) =>
                    setFormData({ ...formData, address: e.target.value })
                  }
                  placeholder="Adresse complète"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Annuler
              </Button>
              <Button type="submit">
                {editingClient ? "Mettre à jour" : "Créer"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deletion: the client's name typed as confirmation */}
      <Dialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Supprimer {deleting?.name}</DialogTitle>
            <DialogDescription>
              Ses licences sont révoquées et son compte est désactivé tout de suite. Ses données
              sont effacées définitivement après le délai de conservation.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleDelete}>
            <div className="grid gap-2 py-4">
              <Label htmlFor="confirm-name">Saisissez « {deleting?.name} » pour confirmer</Label>
              <Input
                id="confirm-name"
                autoComplete="off"
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDeleting(null)}>
                Annuler
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={deleteBusy || confirmName.trim() !== deleting?.name?.trim()}
              >
                Supprimer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Invitation link: single use, 7 days */}
      <Dialog open={!!invite} onOpenChange={(open) => !open && setInvite(null)}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Invitation pour {invite?.client.name}</DialogTitle>
            <DialogDescription>
              {invite?.emailed
                ? `Le lien a été envoyé à ${invite.client.email}. Vous pouvez aussi le copier.`
                : "L'e-mail n'est pas parti : copiez le lien et envoyez-le au client."}{" "}
              Il sert une seule fois et expire dans 7 jours.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input readOnly value={invite?.url || ""} aria-label="Lien d'invitation" onFocus={(e) => e.target.select()} />
            <Button type="button" onClick={copyInvite}>
              <Copy className="mr-2 h-4 w-4" />
              Copier
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
