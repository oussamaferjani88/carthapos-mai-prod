import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { KeyRound, MailCheck } from "lucide-react";
import AuthCard from "@/components/AuthCard";
import { Button } from "@/components/portal/button";
import { Input } from "@/components/portal/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AuthError, apiRequestPasswordReset, authErrorText } from "@/lib/auth";

export default function ForgotPassword() {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"form" | "sending" | "sent" | "unavailable">("form");
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setState("sending");
    try {
      await apiRequestPasswordReset(email.trim());
      setState("sent");
    } catch (err) {
      if (err instanceof AuthError && err.code === "MAIL_NOT_CONFIGURED") return setState("unavailable");
      setError(authErrorText(t, err));
      setState("form");
    }
  };

  if (state === "sent") {
    return (
      <AuthCard icon={MailCheck} title={t("auth.forgot.sentTitle")}>
        <p className="text-center text-sm text-muted-foreground" role="status">{t("auth.forgot.sent", { email: email.trim() })}</p>
        <p className="text-center text-sm text-muted-foreground">{t("auth.pending.spam")}</p>
        <Button asChild className="w-full"><Link to="/login">{t("auth.backToLogin")}</Link></Button>
      </AuthCard>
    );
  }

  if (state === "unavailable") {
    return (
      <AuthCard icon={KeyRound} title={t("auth.forgot.title")}>
        <p className="text-center text-sm text-muted-foreground" role="status">{t("auth.forgot.unavailable")}</p>
        <Button asChild className="w-full"><Link to="/contact">{t("auth.contactUs")}</Link></Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard icon={KeyRound} title={t("auth.forgot.title")}>
      <form onSubmit={submit} className="space-y-5">
        <p className="text-center text-sm text-muted-foreground">{t("auth.forgot.intro")}</p>
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        <div className="space-y-2">
          <Label htmlFor="email">{t("auth.yourEmail")}</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            autoFocus
            required
            placeholder={t("auth.emailPlaceholder")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <Button type="submit" className="w-full" disabled={state === "sending"}>
          {state === "sending" ? t("auth.sending") : t("auth.forgot.send")}
        </Button>
      </form>
    </AuthCard>
  );
}
