import { useState, useEffect } from "react";
import { useLocation, useNavigate, useSearchParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Eye, EyeOff, Lock, Mail, ArrowLeft, Building, LogIn } from "lucide-react";
import AuthSkeleton from "@/components/skeletons/AuthSkeleton";
import LanguageSwitcher from "@/components/LanguageSwitcher";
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
  const [isPageLoading, setIsPageLoading] = useState(true);
  const [rememberMe, setRememberMe] = useState(false);
  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  useEffect(() => {
    const timer = setTimeout(() => setIsPageLoading(false), 500);
    return () => clearTimeout(timer);
  }, []);

  if (isPageLoading) {
    return <AuthSkeleton />;
  }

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
    <div className="min-h-screen bg-background relative overflow-hidden">
      {/* Back to Home Button */}
      <Link 
        to="/" 
        className="absolute top-6 left-6 z-20 flex items-center gap-2 text-sm font-medium text-foreground/80 hover:text-foreground transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        {t("auth.backToHome")}
      </Link>

      {/* Language Switcher */}
      <div className="absolute top-6 right-6 z-20">
        <LanguageSwitcher />
      </div>

      {/* Content */}
      <div className="relative z-10 min-h-screen flex items-center justify-center p-4">
        <Card className="w-full max-w-7xl shadow-2xl overflow-hidden">
          <div className="grid md:grid-cols-[45%_55%] md:min-h-[700px]">
            {/* Left Side - Gradient */}
            <div className="relative hidden md:flex p-12 flex-col justify-between bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500">
              <div>
                <div className="flex items-center gap-2 text-white mb-8">
                  <Building className="w-6 h-6" />
                  <span className="text-xl font-bold">CarthaPos</span>
                </div>
              </div>

              <div className="space-y-6">
                <p className="text-sm text-white/70 uppercase tracking-wider">{t("auth.welcomeBack")}</p>
                <h1 className="text-4xl md:text-5xl font-bold text-white leading-tight">
                  {t("auth.continueManaging")}
                </h1>
              </div>

              {/* Decorative circles */}
              <div className="absolute top-1/4 right-8 w-64 h-64 bg-white/10 rounded-full blur-3xl"></div>
              <div className="absolute bottom-1/4 left-8 w-48 h-48 bg-white/10 rounded-full blur-3xl"></div>
            </div>

            {/* Right Side - Form */}
            <div className="px-5 pb-10 pt-16 md:p-16 flex flex-col justify-center">
              <div className="mb-8 text-center">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-primary/10 mb-4">
                  <LogIn className="w-6 h-6 text-primary" />
                </div>
                <h2 className="text-3xl font-bold mb-2">{t("auth.welcomeBack")}</h2>
                <p className="text-sm text-muted-foreground">
                  {t("auth.loginDescription")}
                </p>
              </div>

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
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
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
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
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
                      className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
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
          </div>
        </Card>
      </div>
    </div>
  );
};

export default Login;
