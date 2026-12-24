import { useState } from "react";
import { useLocation, useNavigate, useSearchParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/portal/button";
import { Input } from "@/components/portal/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import AuthShell from "@/components/AuthShell";
import { AuthError, apiLogin, apiResendVerification, authErrorText, saveAuthSession, clearAccessModeIdentity } from "@/lib/auth";

const Login = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Where the visitor comes from: a sign-up, a new password, the link confirming an e-mail.
  const from = useLocation().state?.notice as string | undefined;
  const verified = useSearchParams()[0].get("verified");
  const [notice, setNotice] = useState(from ?? (verified === "1" ? "noticeVerified" : verified === "0" ? "noticeNotVerified" : ""));
  const [unverified, setUnverified] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    setUnverified(false);

    try {
      const session = await apiLogin(formData.email.trim().toLowerCase(), formData.password);
      saveAuthSession(session);
      clearAccessModeIdentity();

      navigate("/dashboard");
    } catch (err) {
      setError(authErrorText(t, err));
      setUnverified(err instanceof AuthError && err.code === "EMAIL_NOT_VERIFIED");
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    try {
      await apiResendVerification(formData.email.trim());
      setError("");
      setUnverified(false);
      setNotice("resent");
    } catch (err) {
      setError(authErrorText(t, err));
    }
  };

  return (
    <AuthShell back="/" backLabel={t("auth.backToHome")} headline={t("auth.continueManaging")}>
      <h1 className="text-2xl font-bold sm:text-3xl">{t("auth.welcomeBack")}</h1>
      <p className="mt-2 text-muted-foreground">{t("auth.loginDescription")}</p>
      <div className="mt-7">
        <form onSubmit={handleSubmit} className="space-y-5">
                {error && (
                  <Alert variant="destructive">
                    <AlertDescription>
                      {error}
                      {unverified && (
                        <button type="button" onClick={resend} className="mt-1 block font-medium underline">{t("auth.resend")}</button>
                      )}
                    </AlertDescription>
                  </Alert>
                )}
                {notice && !error && (
                  <Alert>
                    <AlertDescription>{t(`auth.${notice}`)}</AlertDescription>
                  </Alert>
                )}

                <div className="space-y-2">
                  <Label htmlFor="email">{t("auth.yourEmail")}</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      placeholder={t("auth.emailPlaceholderCompany")}
                      value={formData.email}
                      onChange={handleChange}
                      required
                      className="pl-10"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password">{t("auth.password")}</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      placeholder={t("auth.passwordPlaceholder")}
                      value={formData.password}
                      onChange={handleChange}
                      required
                      className="pl-10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={t(showPassword ? "common.hidePassword" : "common.showPassword")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="remember"
                      checked={rememberMe}
                      onCheckedChange={(checked) => setRememberMe(checked as boolean)}
                    />
                    <label
                      htmlFor="remember"
                      className="text-sm text-muted-foreground cursor-pointer"
                    >
                      {t("auth.rememberMe")}
                    </label>
                  </div>
                  <Link
                    to="/forgot-password"
                    className="text-sm text-primary hover:underline"
                  >
                    {t("auth.forgotPassword")}
                  </Link>
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={loading}
                >
                  {loading ? t("auth.loggingIn") : t("auth.login")}
                </Button>

                <p className="text-center text-sm text-muted-foreground">
                  {t("auth.dontHaveAccount")}{" "}
                  <Link to="/register" className="text-primary hover:underline font-medium">
                    {t("auth.createAccount")}
                  </Link>
                </p>
              </form>
      </div>
    </AuthShell>
  );
};

export default Login;
