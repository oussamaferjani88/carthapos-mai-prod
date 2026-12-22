/**
 * The terms of use and the privacy policy, in French and English.
 * They describe what CarthaPOS does today. Change them, and UPDATED, when the product changes:
 * what the till sends, what the BI export holds, where the server is, who the hosts are.
 */
export const LEGAL_EMAIL = "contact@carthapos.com";
export const UPDATED = "2026-12-21";

/** A string is a paragraph, an array is a list. */
export type LegalSection = { id: string; title: string; body: (string | string[])[] };
export type LegalDocument = { title: string; intro: string; sections: LegalSection[] };
type Documents = { terms: LegalDocument; privacy: LegalDocument };

const fr: Documents = {
  terms: {
    title: "Conditions d'utilisation",
    intro: "Ces conditions s'appliquent au site CarthaPOS, à votre compte et au logiciel de caisse que vous créez avec. En créant un compte, vous les acceptez.",
    sections: [
      {
        id: "service",
        title: "1. Ce que fait CarthaPOS",
        body: [
          "CarthaPOS vous permet de composer un logiciel de caisse pour votre commerce : vous choisissez votre activité, les modules et le design, puis vous l'installez sur un PC Windows.",
          "La caisse fonctionne sur votre PC. Internet est nécessaire pour l'activer, pas pour vendre.",
        ],
      },
      {
        id: "compte",
        title: "2. Votre compte",
        body: [
          "Donnez des informations exactes et gardez votre mot de passe secret. Vous êtes responsable de ce qui est fait avec votre compte. Si vous pensez que quelqu'un d'autre l'utilise, changez le mot de passe dans « Paramètres » et prévenez-nous.",
        ],
      },
      {
        id: "prix",
        title: "3. Prix et paiement",
        body: [
          "La caisse s'achète une seule fois, sans abonnement. Le prix, les modules compris et, s'il y en a, l'installation, la formation et l'assistance sont ceux convenus avec vous avant l'achat.",
          "Le paiement se fait directement avec nous. Aucun paiement n'est pris sur ce site.",
        ],
      },
      {
        id: "licence",
        title: "4. Votre licence",
        body: [
          "L'achat vous donne le droit d'utiliser la caisse dans votre commerce, avec les modules de votre licence. Le logiciel lui-même reste la propriété de CarthaPOS.",
          [
            "Une licence s'active sur un seul PC, ou sur une clé USB si c'est ce qui a été convenu.",
            "Si vous changez de PC, contactez-nous pour transférer la licence.",
            "Vous ne pouvez pas revendre ou copier le logiciel, ni contourner la vérification de la licence.",
          ],
          "Nous pouvons suspendre une licence qui n'a pas été payée ou qui est utilisée contre ces règles. Sauf urgence, nous vous prévenons avant.",
        ],
      },
      {
        id: "donnees",
        title: "5. Vos données et vos sauvegardes",
        body: [
          "Les données de votre caisse (ventes, produits, clients, stock) vous appartiennent et restent sur votre PC. Nous n'en avons pas de copie.",
          "La caisse fait des sauvegardes, mais elles sont sur le même PC tant que vous ne les copiez pas ailleurs. Gardez-en une copie sur une clé USB ou un autre disque : si le PC est perdu, volé ou en panne, nous ne pouvons pas retrouver vos données.",
          "Notre politique de confidentialité explique ce que nous recevons et pourquoi.",
        ],
      },
      {
        id: "obligations",
        title: "6. Vos obligations de commerçant",
        body: [
          "Vous restez responsable de vos prix, de vos taux de taxe, de vos tickets et de vos déclarations. Vérifiez les réglages de la caisse avec votre comptable avant votre première vente.",
          "Si vous enregistrez des clients ou des employés dans la caisse, c'est à vous de les en informer et de respecter la loi sur les données personnelles.",
        ],
      },
      {
        id: "bi",
        title: "7. Tableaux de bord",
        body: [
          "Vous pouvez exporter les données de votre caisse et nous les envoyer pour obtenir un tableau de bord. Rien ne part sans cette action de votre part.",
          "Les chiffres dépendent des données que vous envoyez. Ils vous aident à décider, mais ne remplacent pas votre comptabilité.",
        ],
      },
      {
        id: "parrainage",
        title: "8. Parrainage",
        body: [
          "Après un achat, vous recevez un code à partager. Le premier achat d'une personne inscrite avec votre code vous donne une commission, au taux en vigueur le jour de cet achat. Votre page « Parrainage » affiche ce taux et vos commissions.",
          "La commission est payée en espèces ou par virement. Elle est annulée si l'achat est annulé. Un code utilisé pour tromper, par exemple pour se parrainer soi-même, peut être retiré.",
        ],
      },
      {
        id: "responsabilite",
        title: "9. Notre responsabilité",
        body: [
          "Nous faisons de notre mieux pour que la caisse et le site marchent bien, mais aucun logiciel n'est sans défaut. Signalez-nous un problème et nous chercherons à le corriger.",
          "Dans la limite permise par la loi, nous ne répondons pas des pertes dues à une panne du PC, à l'absence de sauvegarde, à un mauvais réglage ou à un usage contraire à ces conditions. Rien ici ne retire les droits que la loi vous donne.",
        ],
      },
      {
        id: "fin",
        title: "10. Fermer votre compte",
        body: [
          "Vous pouvez demander la fermeture de votre compte à tout moment. Vos licences sont alors révoquées : une caisse qui se connecte à Internet peut cesser de fonctionner. Exportez vos données avant.",
        ],
      },
      {
        id: "changements",
        title: "11. Changements et droit applicable",
        body: [
          "Si ces conditions changent, la nouvelle version est publiée ici avec sa date. Un changement ne retire pas ce que vous avez déjà acheté.",
          "Le droit tunisien s'applique. En cas de désaccord, contactez-nous d'abord pour chercher une solution. Sinon, les tribunaux tunisiens compétents décident.",
        ],
      },
    ],
  },
  privacy: {
    title: "Politique de confidentialité",
    intro: "Cette page explique quelles données CarthaPOS reçoit, à quoi elles servent et comment les faire supprimer. En bref : votre caisse garde ses données sur votre PC, et nous ne vendons aucune donnée.",
    sections: [
      {
        id: "caisse",
        title: "1. Ce qui reste sur votre PC",
        body: [
          "Vos ventes, produits, clients, employés et stocks sont enregistrés sur le PC de la caisse. Nous n'y avons pas accès.",
          "Quand Internet est disponible, la caisse contacte notre serveur seulement pour la licence. Elle envoie le numéro de la licence, une empreinte du PC (un code calculé à partir du matériel, qui ne contient pas votre nom) et, si vous en utilisez une, l'identifiant de la clé USB.",
        ],
      },
      {
        id: "compte",
        title: "2. Ce que nous gardons pour votre compte",
        body: [
          [
            "Votre nom, celui de votre commerce, votre e-mail et, si vous le donnez, votre téléphone.",
            "Votre mot de passe, sous une forme chiffrée que personne ne peut lire.",
            "Vos projets de caisse : activité, modules, textes, logo et design.",
            "Vos licences, vos achats et leur montant.",
            "Le code de parrainage utilisé et vos commissions.",
            "Un journal de sécurité des connexions et des actions importantes, avec l'adresse IP.",
          ],
          "Ces données servent à créer votre caisse, gérer votre licence, vous répondre et protéger les comptes.",
        ],
      },
      {
        id: "bi",
        title: "3. Les données que vous envoyez pour un tableau de bord",
        body: [
          "Ces données partent seulement si vous exportez un fichier depuis la caisse et nous l'envoyez.",
          "Selon vos modules, le fichier contient vos ventes, produits, stocks, rendez-vous et achats, les noms de vos employés, et les noms, téléphones, e-mails et adresses de vos clients et fournisseurs.",
          "Le tableau de bord n'utilise pas les téléphones, e-mails et adresses de vos clients. Ils restent dans le fichier envoyé, que nous gardons avec votre demande. Vous pouvez nous demander de le supprimer.",
          "Nous utilisons ces données uniquement pour votre tableau de bord. Elles ne sont ni mélangées avec celles d'un autre commerce, ni montrées à un autre client.",
        ],
      },
      {
        id: "partage",
        title: "4. Qui peut les voir",
        body: [
          [
            "Les personnes de notre équipe qui en ont besoin pour leur travail.",
            "Notre hébergeur, Render, dont les serveurs sont aux États-Unis.",
            "GitHub, utilisé pour fabriquer votre installateur. Il reçoit la configuration de votre caisse, jamais vos ventes.",
            "Le service qui envoie nos e-mails, pour votre adresse et le message.",
            "Google Fonts, qui fournit la police de ce site et reçoit votre adresse IP quand vous l'ouvrez.",
            "La personne qui vous a parrainé : elle voit le nom de votre commerce, votre date d'inscription et la commission de votre achat.",
            "Les autorités, si la loi nous y oblige.",
          ],
          "Nous ne vendons pas vos données et ne les utilisons pas pour de la publicité.",
        ],
      },
      {
        id: "duree",
        title: "5. Combien de temps",
        body: [
          "Nous gardons vos données tant que votre compte existe. Quand il est fermé, elles sont effacées après 30 jours : compte, projets, licences, fichiers envoyés et tableaux de bord.",
          "Le journal de sécurité est conservé, car il sert à prouver qui a fait quoi.",
        ],
      },
      {
        id: "cookies",
        title: "6. Cookies",
        body: [
          "Nous utilisons un cookie pour vous garder connecté. Votre navigateur garde aussi votre session, la langue, le thème et votre brouillon de caisse. Il n'y a ni cookie publicitaire, ni outil de mesure d'audience.",
        ],
      },
      {
        id: "droits",
        title: "7. Vos droits",
        body: [
          "Vous pouvez demander à voir vos données, les corriger, les faire supprimer ou vous opposer à leur utilisation. Écrivez-nous depuis l'e-mail de votre compte.",
          "En Tunisie, la loi organique n° 2004-63 du 27 juillet 2004 protège vos données personnelles. Vous pouvez aussi vous adresser à l'Instance nationale de protection des données personnelles (INPDP).",
          "Si vous êtes client d'un commerce qui utilise CarthaPOS, adressez-vous d'abord à ce commerce : c'est lui qui gère vos données.",
        ],
      },
      {
        id: "changements",
        title: "8. Changements",
        body: ["Si cette page change, la nouvelle version est publiée ici avec sa date."],
      },
    ],
  },
};

const en: Documents = {
  terms: {
    title: "Terms of use",
    intro: "These terms apply to the CarthaPOS website, your account and the till software you create with it. By creating an account, you accept them.",
    sections: [
      {
        id: "service",
        title: "1. What CarthaPOS does",
        body: [
          "CarthaPOS lets you put together till software for your shop: you choose your activity, the modules and the design, then install it on a Windows PC.",
          "The till runs on your PC. You need the internet to activate it, not to sell.",
        ],
      },
      {
        id: "compte",
        title: "2. Your account",
        body: [
          "Give correct information and keep your password secret. You are responsible for what is done with your account. If you think someone else is using it, change the password in Settings and tell us.",
        ],
      },
      {
        id: "prix",
        title: "3. Price and payment",
        body: [
          "The till is bought once, with no subscription. The price, the modules included and any installation, training or support are those agreed with you before the purchase.",
          "You pay us directly. No payment is taken on this website.",
        ],
      },
      {
        id: "licence",
        title: "4. Your licence",
        body: [
          "The purchase gives you the right to use the till in your shop, with the modules in your licence. The software itself remains the property of CarthaPOS.",
          [
            "A licence is activated on one PC, or on a USB key if that is what was agreed.",
            "If you change PC, contact us to transfer the licence.",
            "You may not resell or copy the software, or get around the licence check.",
          ],
          "We may suspend a licence that has not been paid for or is used against these rules. Except in an emergency, we warn you first.",
        ],
      },
      {
        id: "donnees",
        title: "5. Your data and your backups",
        body: [
          "Your till's data (sales, products, customers, stock) belongs to you and stays on your PC. We have no copy of it.",
          "The till makes backups, but they are on the same PC until you copy them somewhere else. Keep a copy on a USB key or another disk: if the PC is lost, stolen or broken, we cannot recover your data.",
          "Our privacy policy explains what we receive and why.",
        ],
      },
      {
        id: "obligations",
        title: "6. Your duties as a shop owner",
        body: [
          "You remain responsible for your prices, tax rates, receipts and tax returns. Check the till's settings with your accountant before your first sale.",
          "If you record customers or employees in the till, it is up to you to inform them and to follow the law on personal data.",
        ],
      },
      {
        id: "bi",
        title: "7. Dashboards",
        body: [
          "You can export your till's data and send it to us to get a dashboard. Nothing is sent unless you do this.",
          "The figures depend on the data you send. They help you decide, but do not replace your accounts.",
        ],
      },
      {
        id: "parrainage",
        title: "8. Referrals",
        body: [
          "After a purchase, you receive a code to share. The first purchase by a person who signed up with your code earns you a commission, at the rate in force on the day of that purchase. Your referral page shows this rate and your commissions.",
          "The commission is paid in cash or by bank transfer. It is cancelled if the purchase is cancelled. A code used to deceive, for example to refer yourself, can be withdrawn.",
        ],
      },
      {
        id: "responsabilite",
        title: "9. Our responsibility",
        body: [
          "We do our best to make the till and the website work well, but no software is free of faults. Report a problem and we will try to fix it.",
          "As far as the law allows, we are not liable for losses caused by a PC failure, missing backups, wrong settings or use against these terms. Nothing here removes the rights the law gives you.",
        ],
      },
      {
        id: "fin",
        title: "10. Closing your account",
        body: [
          "You can ask us to close your account at any time. Your licences are then revoked: a till that connects to the internet may stop working. Export your data first.",
        ],
      },
      {
        id: "changements",
        title: "11. Changes and applicable law",
        body: [
          "If these terms change, the new version is published here with its date. A change does not take away what you have already bought.",
          "Tunisian law applies. If we disagree, contact us first to look for a solution. Otherwise, the competent Tunisian courts decide.",
        ],
      },
    ],
  },
  privacy: {
    title: "Privacy policy",
    intro: "This page explains what data CarthaPOS receives, what it is for and how to have it deleted. In short: your till keeps its data on your PC, and we do not sell any data.",
    sections: [
      {
        id: "caisse",
        title: "1. What stays on your PC",
        body: [
          "Your sales, products, customers, employees and stock are stored on the till's PC. We have no access to them.",
          "When the internet is available, the till contacts our server only about the licence. It sends the licence number, a fingerprint of the PC (a code worked out from the hardware, which does not contain your name) and, if you use one, the USB key's identifier.",
        ],
      },
      {
        id: "compte",
        title: "2. What we keep for your account",
        body: [
          [
            "Your name, your shop's name, your e-mail and, if you give it, your phone number.",
            "Your password, in an encrypted form nobody can read.",
            "Your till projects: activity, modules, texts, logo and design.",
            "Your licences, your purchases and their amount.",
            "The referral code you used and your commissions.",
            "A security log of sign-ins and important actions, with the IP address.",
          ],
          "This data is used to create your till, manage your licence, answer you and protect accounts.",
        ],
      },
      {
        id: "bi",
        title: "3. The data you send for a dashboard",
        body: [
          "This data is sent only if you export a file from the till and send it to us.",
          "Depending on your modules, the file holds your sales, products, stock, appointments and purchases, your employees' names, and the names, phone numbers, e-mails and addresses of your customers and suppliers.",
          "The dashboard does not use your customers' phone numbers, e-mails and addresses. They stay in the file you sent, which we keep with your request. You can ask us to delete it.",
          "We use this data only for your dashboard. It is not mixed with another shop's data or shown to another client.",
        ],
      },
      {
        id: "partage",
        title: "4. Who can see it",
        body: [
          [
            "The people on our team who need it for their work.",
            "Our host, Render, whose servers are in the United States.",
            "GitHub, used to build your installer. It receives your till's configuration, never your sales.",
            "The service that sends our e-mails, for your address and the message.",
            "Google Fonts, which provides this website's font and receives your IP address when you open it.",
            "The person who referred you: they see your shop's name, the day you signed up and the commission on your purchase.",
            "The authorities, if the law requires it.",
          ],
          "We do not sell your data or use it for advertising.",
        ],
      },
      {
        id: "duree",
        title: "5. For how long",
        body: [
          "We keep your data as long as your account exists. When it is closed, it is erased after 30 days: account, projects, licences, files sent and dashboards.",
          "The security log is kept, because it proves who did what.",
        ],
      },
      {
        id: "cookies",
        title: "6. Cookies",
        body: [
          "We use one cookie to keep you signed in. Your browser also keeps your session, the language, the theme and your till draft. There are no advertising cookies and no audience measurement.",
        ],
      },
      {
        id: "droits",
        title: "7. Your rights",
        body: [
          "You can ask to see your data, correct it, have it deleted or object to its use. Write to us from your account's e-mail address.",
          "In Tunisia, organic law no. 2004-63 of 27 July 2004 protects your personal data. You can also contact the national data protection authority (INPDP).",
          "If you are a customer of a shop that uses CarthaPOS, contact that shop first: it is the one that manages your data.",
        ],
      },
      {
        id: "changements",
        title: "8. Changes",
        body: ["If this page changes, the new version is published here with its date."],
      },
    ],
  },
};

export const legalDocument = (language: string | undefined, name: keyof Documents) =>
  (language?.startsWith("fr") ? fr : en)[name];
