import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeToggle from "@/components/ThemeToggle";
import { PASSWORD_MIN_LENGTH, apiChangePassword, authErrorText, getAuthClient, getAuthUser } from "@/lib/auth";

const EMPTY = { current: "", next: "", confirm: "" };

/** « Paramètres »: who is signed in, the display, and the password. */
export default function AccountSettings() {
  const { t } = useTranslation();
  const user = getAuthUser();
  const client = getAuthClient();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    if (form.next.length < PASSWORD_MIN_LENGTH) return setError(t("auth.passwordLength", { min: PASSWORD_MIN_LENGTH }));
    if (form.next !== form.confirm) return setError(t("auth.passwordMismatch"));
    setError("");
    setSaving(true);
    try {
      await apiChangePassword(form.current, form.next);
      setForm(EMPTY);
      setSaved(true);
    } catch (err) {
      setError(authErrorText(t, err));
    } finally {
      setSaving(false);
    }
  };

  const details = [
    [t("settings.business"), client?.name],
    [t("settings.name"), user?.username],
    [t("settings.email"), user?.email],
    [t("settings.phone"), client?.phone],
  ].filter(([, value]) => value);
  const fields = [
    ["current", t("settings.currentPassword"), "current-password"],
    ["next", t("auth.reset.newPassword"), "new-password"],
    ["confirm", t("auth.confirmPassword"), "new-password"],
  ] as const;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-[22px]">{t("dashboard.nav.settings")}</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">{t("settings.subtitle")}</p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("settings.account")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="space-y-3 text-sm">
              {details.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="break-words font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-muted-foreground">{t("settings.changeDetails")}</p>
            <div className="flex items-center justify-between border-t pt-4 text-sm">
              {t("settings.display")}
              <div className="flex gap-1">
                <ThemeToggle />
                <LanguageSwitcher />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("settings.password")}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
              {saved && <Alert><AlertDescription>{t("settings.passwordSaved")}</AlertDescription></Alert>}
              {fields.map(([key, label, autoComplete]) => (
                <div key={key} className="space-y-2">
                  <Label htmlFor={`password-${key}`}>{label}</Label>
                  <Input
                    id={`password-${key}`}
                    type="password"
                    autoComplete={autoComplete}
                    required
                    value={form[key]}
                    onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  />
                </div>
              ))}
              <Button type="submit" disabled={saving}>{saving ? t("auth.reset.saving") : t("auth.reset.save")}</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
