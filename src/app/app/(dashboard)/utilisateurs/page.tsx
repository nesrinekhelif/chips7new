"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Card, CardContent,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Plus, Pencil, Trash2, ShieldCheck, User } from "lucide-react";
import { formatDate } from "@/lib/utils";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/workflow";
import { useToast } from "@/components/ui/toast";

interface UserRow {
  id: number;
  username: string;
  nom: string | null;
  role: string;
  roles: string[];
  actif: boolean;
  dernierLogin: string | null;
  createdAt: string;
}

export default function UtilisateursPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/utilisateurs");
    const data = await res.json();
    if (res.ok) {
      setUsers(Array.isArray(data) ? data : []);
    } else {
      toast({ title: "Erreur", description: data.error, variant: "error" });
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleSave(data: any) {
    const url = editing ? `/api/utilisateurs/${editing.id}` : "/api/utilisateurs";
    const method = editing ? "PUT" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await res.json();
    if (!res.ok) {
      toast({ title: "Erreur", description: result.error, variant: "error" });
      return;
    }
    toast({ title: editing ? "Utilisateur modifie" : "Utilisateur cree", variant: "success" });
    setShowCreate(false);
    setEditing(null);
    load();
  }

  async function handleDelete(id: number) {
    if (!confirm("Desactiver cet utilisateur ?")) return;
    const res = await fetch(`/api/utilisateurs/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast({ title: "Utilisateur desactive", variant: "success" });
      load();
    } else {
      const data = await res.json();
      toast({ title: "Erreur", description: data.error, variant: "error" });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Utilisateurs</h1>
          <p className="text-sm text-muted-foreground">
            {users.length} utilisateur(s) - {users.filter(u => u.actif).length} actif(s)
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus className="h-4 w-4" />
          Nouvel utilisateur
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nom d'utilisateur</TableHead>
                <TableHead>Nom</TableHead>
                <TableHead>Accès</TableHead>
                <TableHead>Rôles métier</TableHead>
                <TableHead>Dernier login</TableHead>
                <TableHead className="text-center">Statut</TableHead>
                <TableHead className="text-center">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Chargement...</TableCell></TableRow>
              ) : users.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Aucun utilisateur.</TableCell></TableRow>
              ) : (
                users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        {u.role === "admin" ? (
                          <ShieldCheck className="h-4 w-4 text-primary" />
                        ) : (
                          <User className="h-4 w-4 text-muted-foreground" />
                        )}
                        {u.username}
                      </div>
                    </TableCell>
                    <TableCell>{u.nom || "—"}</TableCell>
                    <TableCell>
                      <Badge variant={u.role === "admin" ? "priority" : "neutral"}>
                        {u.role === "admin" ? "Administrateur" : "Utilisateur"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {(u.roles ?? []).length === 0 ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          u.roles.map((r) => (
                            <Badge key={r} variant="neutral" className="text-[10px]">
                              {ROLE_LABELS[r as Role] ?? r}
                            </Badge>
                          ))
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {u.dernierLogin ? formatDate(u.dernierLogin) : "Jamais"}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant={u.actif ? "success" : "danger"}>
                        {u.actif ? "Actif" : "Inactif"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-center gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditing(u)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          onClick={() => handleDelete(u.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <UserDialog
        open={showCreate || !!editing}
        user={editing}
        onClose={() => { setShowCreate(false); setEditing(null); }}
        onSave={handleSave}
      />
    </div>
  );
}

function UserDialog({ open, user, onClose, onSave }: {
  open: boolean;
  user: UserRow | null;
  onClose: () => void;
  onSave: (data: any) => void;
}) {
  const [form, setForm] = useState<any>({});
  useEffect(() => {
    setForm(user ? {
      username: user.username,
      nom: user.nom || "",
      role: user.role,
      roles: user.roles ?? [],
      actif: user.actif,
      password: "",
    } : {
      role: "user",
      roles: [],
      actif: true,
    });
  }, [user, open]);

  const update = (k: string, v: any) => setForm({ ...form, [k]: v });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{user ? "Modifier l'utilisateur" : "Nouvel utilisateur"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="space-y-2">
            <Label>Nom d'utilisateur *</Label>
            <Input
              value={form.username || ""}
              onChange={(e) => update("username", e.target.value)}
              disabled={!!user}
              placeholder="ex. gerant"
            />
          </div>
          <div className="space-y-2">
            <Label>Nom complet</Label>
            <Input
              value={form.nom || ""}
              onChange={(e) => update("nom", e.target.value)}
              placeholder="ex. Jean Dupont"
            />
          </div>
          <div className="space-y-2">
            <Label>
              Mot de passe {user && <span className="text-muted-foreground">(laisser vide pour conserver)</span>}
            </Label>
            <Input
              type="password"
              value={form.password || ""}
              onChange={(e) => update("password", e.target.value)}
              placeholder={user ? "Nouveau mot de passe..." : "Mot de passe *"}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Role</Label>
              <select
                value={form.role || "user"}
                onChange={(e) => update("role", e.target.value)}
                className="flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm"
              >
                <option value="user">Utilisateur</option>
                <option value="admin">Administrateur (tous les droits)</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>Statut</Label>
              <select
                value={form.actif ? "1" : "0"}
                onChange={(e) => update("actif", e.target.value === "1")}
                className="flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm"
              >
                <option value="1">Actif</option>
                <option value="0">Inactif</option>
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Rôles métier (plusieurs possibles)</Label>
            <div className="grid grid-cols-2 gap-2">
              {ROLES.map((r) => (
                <label key={r} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={(form.roles ?? []).includes(r)}
                    onChange={(e) =>
                      update(
                        "roles",
                        e.target.checked
                          ? [...(form.roles ?? []), r]
                          : (form.roles ?? []).filter((x: string) => x !== r)
                      )
                    }
                    className="h-4 w-4 rounded border-input"
                  />
                  {ROLE_LABELS[r]}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Définissent les actions autorisées dans la procédure (matrice RACI). Un administrateur a tous les droits.
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button
            onClick={() => onSave(form)}            disabled={!user && (!form.username || !form.password)}
          >
            {user ? "Mettre a jour" : "Creer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
