import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2, Upload } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderDispatch } from '../../store/builderContext';
import { useDesignTokens } from '../../store/selectors';
import { POS_CURRENCIES, POS_LANGUAGE_LABEL, POS_LANGUAGES } from './brandOptions';
import {
  ALLOWED_LOGO_MIME,
  brandLogoFromBytes,
  businessInitials,
  isImageDataUri,
  lighterLogo,
  logoMimeLabel,
  readFileBytes,
} from '../../utils/brandUpload';

/**
 * The Brand panel: the identity a client sees everywhere the POS is branded.
 *
 * Every value is a TOKEN (`tokens.business.*`, `tokens.locale.*`), which is
 * what makes the header-bar and logo-image widgets update live as the fields
 * are edited — and what makes each edit a normal undoable step.
 *
 * AUDIENCE. A client uploads their own logo, so the file pipe is treated as
 * hostile input: type allowlist, magic-byte check and a size cap all live in
 * `utils/brandUpload.ts`, and the stored value is ALWAYS a `data:image/*`
 * URI (rendered via `<img>`), never markup. See `locales`/`currencies` below.
 *
 * CURRENCY AND LANGUAGE. The POS select accepts exactly these values
 * (`pos-template/src/pages/Settings.jsx:27-39`): TND, EUR, USD, GBP, CHF and
 * fr, en, es, de. Anything else would be saved but never read by the POS, so
 * the panel only offers the real ones.
 *
 * CONTACT & TAX. `address`/`phone`/`email`/`website`/`taxId` and
 * `locale.taxRate` were already in the token schema and already reach the
 * generated POS (`legacyMapping.ts`'s `business.*`/`locale.taxRate` rows) —
 * this panel was simply the one place that never surfaced them. The
 * phone/email/website checks mirror `pos-template/src/pages/Settings.jsx`'s
 * own `validateField` byte for byte, so a value accepted here is guaranteed
 * to pass the real POS Settings page too.
 */
export interface BrandPanelProps {
  /**
   * Which half to render. `all` (the default) is the stand-alone panel; the Look
   * panel embeds `identity` (name, title, logo) and `details` (contact, currency,
   * tax) separately. Each instance owns its own fields and status line.
   */
  readonly part?: 'all' | 'identity' | 'details';
}

export function BrandPanel({ part = 'all' }: BrandPanelProps = {}) {
  const show = (section: 'identity' | 'details') => part === 'all' || part === section;
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const tokens = useDesignTokens();

  const [name, setName] = useState(tokens.business.name);
  const [appTitle, setAppTitle] = useState(tokens.business.appTitle);
  const [address, setAddress] = useState(tokens.business.address);
  const [phone, setPhone] = useState(tokens.business.phone);
  const [email, setEmail] = useState(tokens.business.email);
  const [website, setWebsite] = useState(tokens.business.website);
  const [taxId, setTaxId] = useState(tokens.business.taxId);
  const [taxRate, setTaxRate] = useState(String(tokens.locale.taxRate));
  const [issue, setIssue] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);

  // Adopt brand values when a token changes under us (a template, an undo, a
  // preset) rather than continuing to edit stale text.
  useEffect(() => {
    setName(tokens.business.name);
    setAppTitle(tokens.business.appTitle);
    setAddress(tokens.business.address);
    setPhone(tokens.business.phone);
    setEmail(tokens.business.email);
    setWebsite(tokens.business.website);
    setTaxId(tokens.business.taxId);
    setTaxRate(String(tokens.locale.taxRate));
  }, [
    tokens.business.name,
    tokens.business.appTitle,
    tokens.business.address,
    tokens.business.phone,
    tokens.business.email,
    tokens.business.website,
    tokens.business.taxId,
    tokens.locale.taxRate,
  ]);

  const commitBusiness = (next: Partial<typeof tokens.business>) => {
    dispatch({
      type: 'tokens/set',
      group: 'business',
      values: { ...tokens.business, ...next },
    });
  };

  const commitName = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setName(tokens.business.name);
      setIssue(t('brand.nameError'));
      return;
    }
    setIssue(null);
    setName(trimmed);
    if (trimmed !== tokens.business.name) commitBusiness({ name: trimmed });
  };

  const commitAppTitle = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setAppTitle(tokens.business.appTitle);
      setIssue(t('brand.appTitleError'));
      return;
    }
    setIssue(null);
    setAppTitle(trimmed);
    if (trimmed !== tokens.business.appTitle) commitBusiness({ appTitle: trimmed });
  };

  const commitAddress = (raw: string) => {
    const trimmed = raw.trim();
    setIssue(null);
    setAddress(trimmed);
    if (trimmed !== tokens.business.address) commitBusiness({ address: trimmed });
  };

  const commitTaxId = (raw: string) => {
    const trimmed = raw.trim();
    setIssue(null);
    setTaxId(trimmed);
    if (trimmed !== tokens.business.taxId) commitBusiness({ taxId: trimmed });
  };

  // Mirrors pos-template/src/pages/Settings.jsx's own `validateField`, so a
  // value accepted here is guaranteed to pass the real POS Settings page too.
  const commitPhone = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed !== '' && !/^[\d\s+\-()]{4,20}$/.test(trimmed)) {
      setPhone(tokens.business.phone);
      setIssue(t('brand.phoneError'));
      return;
    }
    setIssue(null);
    setPhone(trimmed);
    if (trimmed !== tokens.business.phone) commitBusiness({ phone: trimmed });
  };

  const commitEmail = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmail(tokens.business.email);
      setIssue(t('brand.emailError'));
      return;
    }
    setIssue(null);
    setEmail(trimmed);
    if (trimmed !== tokens.business.email) commitBusiness({ email: trimmed });
  };

  const commitWebsite = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed !== '') {
      try {
        new URL(trimmed);
      } catch {
        setWebsite(tokens.business.website);
        setIssue(t('brand.websiteError'));
        return;
      }
    }
    setIssue(null);
    setWebsite(trimmed);
    if (trimmed !== tokens.business.website) commitBusiness({ website: trimmed });
  };

  const commitTaxRate = (raw: string) => {
    const parsed = Number(raw.trim());
    if (raw.trim() === '' || !Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      setTaxRate(String(tokens.locale.taxRate));
      setIssue(t('brand.taxRateError'));
      return;
    }
    setIssue(null);
    setTaxRate(String(parsed));
    if (parsed !== tokens.locale.taxRate) {
      dispatch({
        type: 'tokens/set',
        group: 'locale',
        values: { ...tokens.locale, taxRate: parsed },
      });
    }
  };

  const onLogoPicked = async (file: File | undefined) => {
    setLogoError(null);
    if (!file) return;
    const picture = await lighterLogo(file);
    const bytes = await readFileBytes(picture);
    const result = brandLogoFromBytes({ name: file.name, type: picture.type, bytes });
    if (result.status === 'error') {
      setLogoError(t(`brand.errors.${result.error}`));
      return;
    }
    commitBusiness({ logo: result.dataUri });
  };

  return (
    <section
      className={part === 'all' ? 'flex h-full flex-col gap-4 overflow-y-auto p-3' : 'flex flex-col gap-4'}
      data-testid={part === 'all' ? 'panel-brand' : `panel-brand-${part}`}
    >
      {part === 'all' ? (
        <header className="space-y-1">
          <h2 className="text-sm font-medium">{t('panels.brandTitle')}</h2>
          <p className="text-xs text-muted-foreground">{t('panels.brandHint')}</p>
        </header>
      ) : null}

      {show('identity') ? (
        <div className="space-y-1.5">
          <Label htmlFor="pb-brand-name" className="text-xs">
            {t('brand.name')}
          </Label>
          <Input
            id="pb-brand-name"
            value={name}
            maxLength={80}
            placeholder={t('brand.namePlaceholder')}
            onChange={(event) => setName(event.target.value)}
            onBlur={(event) => commitName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitName(event.currentTarget.value);
              }
            }}
          />
        </div>
      ) : null}

      {show('identity') ? (
        <div className="space-y-1.5">
          <Label htmlFor="pb-brand-apptitle" className="text-xs">
            {t('brand.appTitle')}
          </Label>
          <Input
            id="pb-brand-apptitle"
            value={appTitle}
            maxLength={80}
            placeholder={t('brand.appTitlePlaceholder')}
            onChange={(event) => setAppTitle(event.target.value)}
            onBlur={(event) => commitAppTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitAppTitle(event.currentTarget.value);
              }
            }}
          />
          <p className="text-xs text-muted-foreground">{t('brand.appTitleHint')}</p>
        </div>
      ) : null}

      {show('identity') ? (
        <div className="space-y-1.5">
          <Label className="text-xs">{t('brand.logo')}</Label>
          <div
            className="flex items-center gap-3 rounded-md border bg-card p-2"
            role="img"
            aria-label={t('brand.logoPreview')}
          >
            {isImageDataUri(tokens.business.logo) ? (
              <img
                src={tokens.business.logo}
                alt=""
                className="h-12 w-12 rounded object-contain"
                draggable={false}
              />
            ) : (
              <span
                aria-hidden
                className="flex h-12 w-12 items-center justify-center rounded"
                style={{ background: 'var(--pb-primary, #3b82f6)', color: '#ffffff', fontWeight: 700 }}
              >
                {businessInitials(tokens.business.name)}
              </span>
            )}
            <div className="flex flex-col gap-1">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs hover:bg-accent">
                <Upload aria-hidden className="size-3.5" />
                <span>{t('brand.logoAdd')}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="sr-only"
                  onChange={(event) => {
                    void onLogoPicked(event.target.files?.[0]);
                    try {
                      // Allow picking the same file again.
                      event.currentTarget.value = '';
                    } catch {
                      // jsdom refuses programmatic value writes on file inputs.
                    }
                  }}
                />
              </label>
              {tokens.business.logo ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs"
                  onClick={() => commitBusiness({ logo: '' })}
                >
                  <Trash2 aria-hidden className="size-3.5" />
                  {t('brand.logoRemove')}
                </Button>
              ) : null}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {t('brand.logoHint', {
              formats: ALLOWED_LOGO_MIME.map(logoMimeLabel).join(', '),
            })}
          </p>
          {logoError ? (
            <p role="status" aria-live="polite" className="text-xs text-destructive">
              {logoError}
            </p>
          ) : null}
        </div>
      ) : null}

      {show('details') ? (
        <div className="space-y-3">
          <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {t('brand.contactSectionTitle')}
          </h3>

          <div className="space-y-1.5">
            <Label htmlFor="pb-brand-address" className="text-xs">
              {t('brand.address')}
            </Label>
            <Input
              id="pb-brand-address"
              value={address}
              maxLength={160}
              placeholder={t('brand.addressPlaceholder')}
              onChange={(event) => setAddress(event.target.value)}
              onBlur={(event) => commitAddress(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commitAddress(event.currentTarget.value);
                }
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pb-brand-phone" className="text-xs">
                {t('brand.phone')}
              </Label>
              <Input
                id="pb-brand-phone"
                type="tel"
                value={phone}
                maxLength={20}
                placeholder={t('brand.phonePlaceholder')}
                onChange={(event) => setPhone(event.target.value)}
                onBlur={(event) => commitPhone(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitPhone(event.currentTarget.value);
                  }
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pb-brand-email" className="text-xs">
                {t('brand.email')}
              </Label>
              <Input
                id="pb-brand-email"
                type="email"
                value={email}
                maxLength={80}
                placeholder={t('brand.emailPlaceholder')}
                onChange={(event) => setEmail(event.target.value)}
                onBlur={(event) => commitEmail(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitEmail(event.currentTarget.value);
                  }
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pb-brand-website" className="text-xs">
                {t('brand.website')}
              </Label>
              <Input
                id="pb-brand-website"
                type="url"
                value={website}
                maxLength={120}
                placeholder={t('brand.websitePlaceholder')}
                onChange={(event) => setWebsite(event.target.value)}
                onBlur={(event) => commitWebsite(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitWebsite(event.currentTarget.value);
                  }
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pb-brand-taxid" className="text-xs">
                {t('brand.taxId')}
              </Label>
              <Input
                id="pb-brand-taxid"
                value={taxId}
                maxLength={40}
                placeholder={t('brand.taxIdPlaceholder')}
                onChange={(event) => setTaxId(event.target.value)}
                onBlur={(event) => commitTaxId(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitTaxId(event.currentTarget.value);
                  }
                }}
              />
            </div>
          </div>
        </div>
      ) : null}

      {show('details') ? (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="pb-brand-currency" className="text-xs">
              {t('brand.currency')}
            </Label>
            <select
              id="pb-brand-currency"
              className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={tokens.locale.currency}
              onChange={(event) =>
                dispatch({
                  type: 'tokens/set',
                  group: 'locale',
                  values: { ...tokens.locale, currency: event.target.value },
                })
              }
            >
              {POS_CURRENCIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pb-brand-language" className="text-xs">
              {t('brand.language')}
            </Label>
            <p id="pb-brand-language-hint" className="text-[11px] text-muted-foreground">
              {t('brand.languageHint')}
            </p>
            <select
              id="pb-brand-language"
              aria-describedby="pb-brand-language-hint"
              className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={tokens.locale.language}
              onChange={(event) =>
                dispatch({
                  type: 'tokens/set',
                  group: 'locale',
                  values: { ...tokens.locale, language: event.target.value },
                })
              }
            >
              {POS_LANGUAGES.map((value) => (
                <option key={value} value={value}>
                  {POS_LANGUAGE_LABEL[value]}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

      {show('details') ? (
        <div className="space-y-1.5">
          <Label htmlFor="pb-brand-taxrate" className="text-xs">
            {t('brand.taxRate')}
          </Label>
          <div className="flex items-center gap-1.5">
            <Input
              id="pb-brand-taxrate"
              type="number"
              className="w-20"
              min={0}
              max={100}
              step={0.1}
              value={taxRate}
              onChange={(event) => setTaxRate(event.target.value)}
              onBlur={(event) => commitTaxRate(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commitTaxRate(event.currentTarget.value);
                }
              }}
            />
            <span className="text-xs text-muted-foreground">%</span>
          </div>
        </div>
      ) : null}

      <p role="status" aria-live="polite" className="min-h-4 text-xs">
        {issue ?? ''}
      </p>
    </section>
  );
}