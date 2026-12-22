import { useState, useEffect } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Eye, EyeOff, Lock, Mail, User, Building, Store, Users, Phone, MapPin, Hash, ArrowLeft } from "lucide-react";
import AuthSkeleton from "@/components/skeletons/AuthSkeleton";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { PASSWORD_MIN_LENGTH, apiRegister, apiGetInvite, apiAcceptInvite, authErrorText, clearAccessModeIdentity } from "@/lib/auth";
import { SIGNUP_ACTIVITIES, rememberSignupSector } from "@/lib/signupSector";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const Register = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [isPageLoading, setIsPageLoading] = useState(true);
  const [accountType, setAccountType] = useState<"normal" | "business" | "reseller">("normal");
  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
    // Business Owner fields
    businessName: "",
    businessType: "",
    businessAddress: "",
    businessPhone: "",
    // Reseller fields
    companyName: "",
    resellerAddress: "",
    resellerPhone: "",
  });

  useEffect(() => {
    const timer = setTimeout(() => setIsPageLoading(false), 500);
    return () => clearTimeout(timer);
  }, []);

  // ?invite=<token>: the account of a client created by CarthaPOS. Its e-mail is fixed.
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get("invite");
  // ?ref=<code>: the link an affiliate shares.
  const [referralCode, setReferralCode] = useState(() => (searchParams.get("ref") || "").trim().toUpperCase().slice(0, 20));
  const [invite, setInvite] = useState<{ email: string; clientName: string } | null>(null);
  useEffect(() => {
    if (!inviteToken) return;
    apiGetInvite(inviteToken)
      .then((d) => {
        setInvite(d);
        setFormData((prev) => ({ ...prev, email: d.email, businessName: d.clientName }));
      })
      .catch((e) => setError(authErrorText(t, e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteToken]);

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

  const validateForm = () => {
    if (formData.password.length < PASSWORD_MIN_LENGTH) {
      setError(t("auth.passwordLength", { min: PASSWORD_MIN_LENGTH }));
      return false;
    }
    if (formData.password !== formData.confirmPassword) {
      setError(t("auth.passwordMismatch"));
      return false;
    }
    if (accountType === "business" && (!formData.businessName.trim() || !formData.businessType)) {
      setError(t("auth.businessMissing"));
      return false;
    }
    if (accountType === "reseller" && !formData.companyName.trim()) {
      setError(t("auth.companyMissing"));
      return false;
    }
    if (!acceptTerms) {
      setError(t("auth.acceptTerms"));
      return false;
    }
    return true;
  };

  // Get gradient colors based on account type
  const getGradientColors = () => {
    switch(accountType) {
      case "normal":
        return "from-blue-400 via-purple-400 to-pink-400"; // Blue/Purple/Pink
      case "business":
        return "from-orange-400 via-amber-400 to-yellow-400"; // Orange/Amber (from screenshot)
      case "reseller":
        return "from-green-400 via-emerald-400 to-teal-400"; // Green/Teal
      default:
        return "from-blue-400 via-purple-400 to-pink-400";
    }
  };

  // Get tagline based on account type
  const getTagline = () => {
    switch(accountType) {
      case "normal":
        return t("auth.taglineNormal");
      case "business":
        return t("auth.taglineBusiness");
      case "reseller":
        return t("auth.taglineReseller");
      default:
        return t("auth.taglineNormal");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!validateForm()) {
      return;
    }

    setLoading(true);

    try {
      // Only what the chosen account type shows is sent.
      const { name: businessName, phone, address } = {
        normal: { name: formData.fullName, phone: "", address: "" },
        business: { name: formData.businessName.trim(), phone: formData.businessPhone, address: formData.businessAddress },
        reseller: { name: formData.companyName.trim(), phone: formData.resellerPhone, address: formData.resellerAddress },
      }[accountType];

      const username = formData.fullName || formData.email.split("@")[0] || `user-${Date.now()}`;
      clearAccessModeIdentity();
      if (inviteToken) {
        // Invitation: the account is created and its e-mail is verified; sign in next.
        await apiAcceptInvite({ token: inviteToken, username, password: formData.password, referralCode: referralCode.trim() || undefined });
        navigate("/login", { state: { notice: "noticeRegistered" } });
        return;
      }
      const result = await apiRegister({
        username,
        email: formData.email.trim(),
        password: formData.password,
        businessName,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        accountType,
        referralCode: referralCode.trim() || undefined,
      });
      if (accountType === "business") rememberSignupSector(formData.email, formData.businessType);
      if (!result.pending) {
        // Local testing without e-mail verification: the account is active, sign in next.
        navigate("/login", { state: { notice: "noticeRegistered" } });
        return;
      }
      // No session until the e-mail is confirmed (the link in the e-mail).
      navigate("/verification-pending", { state: { email: formData.email.trim() } });
    } catch (err) {
      setError(authErrorText(t, err));
    } finally {
      setLoading(false);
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
          <div className="grid md:grid-cols-[45%_55%] md:min-h-[800px]">
            {/* Left Side - Dynamic Gradient */}
            <div className={`relative hidden md:flex p-12 flex-col justify-between bg-gradient-to-br ${getGradientColors()} transition-all duration-700 ease-in-out`}>
              <div>
                <div className="flex items-center gap-2 text-black/80 mb-8">
                  <Building className="w-6 h-6" />
                  <span className="text-xl font-bold">CarthaPos</span>
                </div>
              </div>

              <div className="space-y-6">
                <p className="text-sm text-black/70 uppercase tracking-wider">{t("auth.youCan")}</p>
                <h1 className="text-4xl md:text-5xl font-bold text-black leading-tight">
                  {getTagline()}
                </h1>
              </div>

              {/* Decorative circles */}
              <div className="absolute top-1/4 right-8 w-64 h-64 bg-white/10 rounded-full blur-3xl"></div>
              <div className="absolute bottom-1/4 left-8 w-48 h-48 bg-white/10 rounded-full blur-3xl"></div>
            </div>

            {/* Right Side - Form */}
            <div className="px-5 pb-10 pt-16 md:p-16 md:overflow-y-auto md:max-h-[800px]">
              <div className="mb-8 text-center">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-primary/10 mb-4">
                  <User className="w-6 h-6 text-primary" />
                </div>
                <h2 className="text-3xl font-bold mb-2">{t("auth.registerTitle")}</h2>
                <p className="text-sm text-muted-foreground">
                  {t("auth.accountCreation")}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6">
                {error && (
                  <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}
                
                {/* Account Type Selection - Tab Style */}
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 p-1 bg-accent rounded-lg">
                    <button
                      type="button"
                      onClick={() => setAccountType("normal")}
                      className={`min-w-0 py-3 px-1 sm:px-4 rounded-md text-xs sm:text-sm font-medium transition-all ${
                        accountType === "normal"
                          ? "bg-background shadow-sm"
                          : "hover:bg-background/50"
                      }`}
                    >
                      <User className="w-4 h-4 mx-auto mb-1" />
                      {t("auth.normalUser")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccountType("business")}
                      className={`min-w-0 py-3 px-1 sm:px-4 rounded-md text-xs sm:text-sm font-medium transition-all ${
                        accountType === "business"
                          ? "bg-background shadow-sm"
                          : "hover:bg-background/50"
                      }`}
                    >
                      <Store className="w-4 h-4 mx-auto mb-1" />
                      {t("auth.businessOwner")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccountType("reseller")}
                      className={`min-w-0 py-3 px-1 sm:px-4 rounded-md text-xs sm:text-sm font-medium transition-all ${
                        accountType === "reseller"
                          ? "bg-background shadow-sm"
                          : "hover:bg-background/50"
                      }`}
                    >
                      <Users className="w-4 h-4 mx-auto mb-1" />
                      {t("auth.reseller")}
                    </button>
                  </div>
                </div>

              {/* Basic Information */}
              <div className="space-y-2">
                <Label htmlFor="fullName">{t("auth.fullName")}</Label>
                <div className="relative">
                  <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="fullName"
                    name="fullName"
                    type="text"
                    placeholder={t("auth.fullNamePlaceholder")}
                    value={formData.fullName}
                    onChange={handleChange}
                    required
                    className="pl-10"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">{t("auth.email")}</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    placeholder={t("auth.emailPlaceholder")}
                    value={formData.email}
                    onChange={handleChange}
                    readOnly={!!invite}
                    required
                    className="pl-10"
                  />
                </div>
              </div>

              {/* Referral Code (Optional for all) */}
              <div className="space-y-2">
                <Label htmlFor="referralCode">{t("auth.referralCode")}</Label>
                <div className="relative">
                  <Hash className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="referralCode"
                    type="text"
                    placeholder={t("auth.referralCodePlaceholder")}
                    value={referralCode}
                    onChange={(e) => {
                      setReferralCode(e.target.value.toUpperCase());
                      setError("");
                    }}
                    maxLength={20}
                    className="pl-10"
                  />
                </div>
                <p className="text-xs text-muted-foreground">{t("auth.referralCodeHelp")}</p>
              </div>

              {/* Business Owner Additional Fields */}
              {accountType === "business" && (
                <div className="space-y-4 p-4 border rounded-lg bg-accent/50">
                  <h3 className="font-semibold text-sm">{t("auth.businessInfo")}</h3>
                  
                  <div className="space-y-2">
                    <Label htmlFor="businessName">{t("auth.businessName")} *</Label>
                    <div className="relative">
                      <Store className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="businessName"
                        name="businessName"
                        type="text"
                        placeholder={t("auth.businessNamePlaceholder")}
                        value={formData.businessName}
                        onChange={handleChange}
                        required
                        className="pl-10"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="businessType">{t("auth.businessType")} *</Label>
                    <Select 
                      value={formData.businessType} 
                      onValueChange={(value) => setFormData({...formData, businessType: value})}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={t("auth.businessTypePlaceholder")} />
                      </SelectTrigger>
                      <SelectContent>
                        {SIGNUP_ACTIVITIES.map(({ id }) => (
                          <SelectItem key={id} value={id}>{t(`auth.${id}`)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="businessAddress">{t("auth.businessAddress")}</Label>
                    <div className="relative">
                      <MapPin className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="businessAddress"
                        name="businessAddress"
                        type="text"
                        placeholder={t("auth.businessAddressPlaceholder")}
                        value={formData.businessAddress}
                        onChange={handleChange}
                        className="pl-10"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="businessPhone">{t("auth.businessPhone")}</Label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="businessPhone"
                        name="businessPhone"
                        type="tel"
                        placeholder={t("auth.businessPhonePlaceholder")}
                        value={formData.businessPhone}
                        onChange={handleChange}
                        className="pl-10"
                      />
                    </div>
                  </div>

                </div>
              )}

              {/* Reseller Additional Fields */}
              {accountType === "reseller" && (
                <div className="space-y-4 p-4 border rounded-lg bg-accent/50">
                  <h3 className="font-semibold text-sm">{t("auth.resellerInfo")}</h3>
                  
                  <div className="space-y-2">
                    <Label htmlFor="companyName">{t("auth.companyName")} *</Label>
                    <div className="relative">
                      <Building className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="companyName"
                        name="companyName"
                        type="text"
                        placeholder={t("auth.companyNamePlaceholder")}
                        value={formData.companyName}
                        onChange={handleChange}
                        required
                        className="pl-10"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="resellerAddress">{t("auth.resellerAddress")}</Label>
                    <div className="relative">
                      <MapPin className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="resellerAddress"
                        name="resellerAddress"
                        type="text"
                        placeholder={t("auth.resellerAddressPlaceholder")}
                        value={formData.resellerAddress}
                        onChange={handleChange}
                        className="pl-10"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="resellerPhone">{t("auth.resellerPhone")}</Label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="resellerPhone"
                        name="resellerPhone"
                        type="tel"
                        placeholder={t("auth.resellerPhonePlaceholder")}
                        value={formData.resellerPhone}
                        onChange={handleChange}
                        className="pl-10"
                      />
                    </div>
                  </div>

                </div>
              )}

              {/* Password Fields */}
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

              <div className="space-y-2">
                <Label htmlFor="confirmPassword">{t("auth.confirmPassword")}</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="confirmPassword"
                    name="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    placeholder={t("auth.confirmPasswordPlaceholder")}
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    required
                    className="pl-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center space-x-2">
                <Checkbox
                  id="terms"
                  checked={acceptTerms}
                  onCheckedChange={(checked) => setAcceptTerms(checked as boolean)}
                />
                <label
                  htmlFor="terms"
                  className="text-sm text-muted-foreground leading-snug peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                >
                  {t("auth.agreeToTerms")}{" "}
                  {/* In a new tab: what is already typed here must not be lost. */}
                  <Link to="/terms" target="_blank" className="text-primary hover:underline">
                    {t("auth.termsAndConditions")}
                  </Link>{" "}
                  {t("auth.andThe")}{" "}
                  <Link to="/privacy" target="_blank" className="text-primary hover:underline">
                    {t("auth.privacyPolicy")}
                  </Link>
                </label>
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={loading}
              >
                {loading ? t("auth.creatingAccount") : t("auth.createAccount")}
              </Button>

              <p className="text-center text-sm text-muted-foreground">
                {t("auth.alreadyHaveAccount")}{" "}
                <Link to="/login" className="text-primary hover:underline font-medium">
                  {t("auth.login")}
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

export default Register;
