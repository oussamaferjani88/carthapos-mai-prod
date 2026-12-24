import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Copy, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/portal/button";
import { Input } from "@/components/portal/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PageTop, Section } from "@/components/site/Section";
import { LEGAL_EMAIL } from "@/content/legal";
import { siteText } from "@/content/site";

/** The message leaves from the visitor's own e-mail app: the site sends nothing itself. */
export default function Contact() {
  const { i18n } = useTranslation();
  const text = siteText(i18n.resolvedLanguage ?? "fr");
  const { contact } = text;
  const forPrice = useSearchParams()[0].get("sujet") === "prix";
  const [form, setForm] = useState({ name: "", shop: "", subject: forPrice ? text.price.cta : "", message: "" });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value });

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const signature = [form.name, form.shop].filter(Boolean).join(", ");
    window.location.href = `mailto:${LEGAL_EMAIL}?subject=${encodeURIComponent(form.subject)}&body=${encodeURIComponent(`${form.message}\n\n${signature}`)}`;
  };
  const copy = async () => {
    await navigator.clipboard.writeText(LEGAL_EMAIL);
    toast.success(contact.copied);
  };

  return (
    <main>
      <PageTop title={contact.title} text={contact.text} />
      <Section>
        <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
          <form onSubmit={send} className="space-y-5 rounded-xl border bg-card p-6 sm:p-8">
            <h2 className="text-lg">{contact.write}</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="c-name">{contact.name}</Label><Input id="c-name" autoComplete="name" required value={form.name} onChange={set("name")} /></div>
              <div className="space-y-2"><Label htmlFor="c-shop">{contact.shop}</Label><Input id="c-shop" autoComplete="organization" value={form.shop} onChange={set("shop")} /></div>
            </div>
            <div className="space-y-2"><Label htmlFor="c-subject">{contact.subject}</Label><Input id="c-subject" required value={form.subject} onChange={set("subject")} /></div>
            <div className="space-y-2"><Label htmlFor="c-message">{contact.message}</Label><Textarea id="c-message" required rows={6} value={form.message} onChange={set("message")} /></div>
            <Button type="submit"><Send />{contact.send}</Button>
            <p className="text-sm text-muted-foreground">{contact.how}</p>
          </form>
          <div className="rounded-xl border bg-card p-6">
            <span className="flex size-11 items-center justify-center rounded-lg bg-accent text-primary"><Mail className="size-5" /></span>
            <h2 className="mt-4 text-lg">E-mail</h2>
            <a href={`mailto:${LEGAL_EMAIL}`} className="mt-1 block break-words font-medium text-primary hover:underline">{LEGAL_EMAIL}</a>
            <Button variant="outline" className="mt-4" onClick={copy}><Copy />{contact.copy}</Button>
          </div>
        </div>
      </Section>
    </main>
  );
}
