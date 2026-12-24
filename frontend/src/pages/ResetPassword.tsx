import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import AuthCard from "@/components/AuthCard";
import { Button } from "@/components/portal/button";
import { Input } from "@/components/portal/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AuthError, PASSWORD_MIN_LENGTH, apiConfirmPasswordReset, authErrorText, clearAuth } from "@/lib/auth";

/** The page the e-mailed link opens: /reset-password?token=… */
export default function ResetPassword() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  // Kept here, and taken out of the address bar and the history: it opens the account.
  const [token] = useState(() => params.get("token") ?? "");
  useEffect(() => {
    if (token) window.history.replaceState(window.history.state, "", pathname);
  }, [token, pathname]);

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [badLink, setBadLink] = useState(!token);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < PASSWORD_MIN_LENGTH) return setError(t("auth.passwordLength", { min: PASSWORD_MIN_LENGTH }));
    if (password !== confirm) return setError(t("auth.passwordMismatch"));
    setError("");
    setSaving(true);
    try {
      await apiConfirmPasswordReset(token, password);
      clearAuth(); // every session has ended, this browser's too
      navigate("/login", { replace: true, state: { notice: "noticeReset" } });
    } catch (err) {
      if (err instanceof AuthError && err.code === "INVALID_TOKEN") setBadLink(true);
      else setError(authErrorText(t, err));
      setSaving(false);
    }
  };

  if (badLink) {
    return (
      <AuthCard icon={KeyRound} title={t("auth.reset.title")}>
        <p className="text-center text-sm text-muted-foreground" role="alert">{t("auth.reset.badLink")}</p>
        <Button asChild className="w-full"><Link to="/forgot-password">{t("auth.reset.again")}</Link></Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard icon={KeyRound} title={t("auth.reset.title")}>
      <form onSubmit={submit} className="space-y-5">
        <p className="text-center text-sm text-muted-foreground">{t("auth.reset.intro", { min: PASSWORD_MIN_LENGTH })}</p>
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        <div className="space-y-2">
          <Label htmlFor="password">{t("auth.reset.newPassword")}</Label>
          <div className="relative">
            <Input
              id="password"
              type={visible ? "text" : "password"}
              autoComplete="new-password"
              autoFocus
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pr-10"
            />
            <button
              type="button"
              aria-label={t("auth.password")}
              aria-pressed={visible}
              onClick={() => setVisible(!visible)}
              className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
            >
              {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm">{t("auth.confirmPassword")}</Label>
          <Input
            id="confirm"
            type={visible ? "text" : "password"}
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        <Button type="submit" className="w-full" disabled={saving}>
          {saving ? t("auth.reset.saving") : t("auth.reset.save")}
        </Button>
      </form>
    </AuthCard>
  );
}
