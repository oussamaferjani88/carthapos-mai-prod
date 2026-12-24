import { useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { MailCheck } from "lucide-react";
import AuthCard from "@/components/AuthCard";
import { Button } from "@/components/portal/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { apiResendVerification, authErrorText } from "@/lib/auth";

/** After a sign-up: the account opens with the link sent to its e-mail. */
export default function VerificationPending() {
  const { t } = useTranslation();
  const email: string | undefined = useLocation().state?.email;
  const [sending, setSending] = useState(false);
  const [answer, setAnswer] = useState<{ ok: boolean; text: string } | null>(null);

  if (!email) return <Navigate to="/login" replace />;

  const resend = async () => {
    setSending(true);
    setAnswer(null);
    try {
      await apiResendVerification(email);
      setAnswer({ ok: true, text: t("auth.resent") });
    } catch (err) {
      setAnswer({ ok: false, text: authErrorText(t, err) });
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthCard icon={MailCheck} title={t("auth.pending.title")}>
      <div className="space-y-3 text-[15px] leading-relaxed">
        <p className="font-medium">{t("auth.pending.sentTo", { email })}</p>
        <p className="text-muted-foreground">{t("auth.pending.open")}</p>
        <p className="text-muted-foreground">{t("auth.pending.spam")}</p>
      </div>
      {answer && (
        <Alert variant={answer.ok ? "default" : "destructive"}>
          <AlertDescription>{answer.text}</AlertDescription>
        </Alert>
      )}
      <Button variant="outline" className="w-full" onClick={resend} disabled={sending}>
        {sending ? t("auth.sending") : t("auth.resend")}
      </Button>
    </AuthCard>
  );
}
