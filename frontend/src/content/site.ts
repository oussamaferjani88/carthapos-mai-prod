/**
 * What the public pages say, in French and English. Only what the product does today
 * (backend/config/moduleCatalog.json, status `real`): no invented figures, customers or promises.
 */
import type { LucideIcon } from "lucide-react";
import { Archive, Boxes, CalendarDays, ChefHat, Users, Wallet,
  DatabaseBackup, FileSpreadsheet, MonitorSmartphone, Palette, Printer, Scale, ScanBarcode, UserCog, WifiOff } from "lucide-react";

type Titled = { title: string; text: string };
/** A small piece of a till shown over a photo: an example. */
export type Piece = { title?: string; lines: string[][]; button?: string };
type Group = { id: string; title: string; items: Titled[] };
type Site = {
  hero: { title: string; text: string; start: string; see: string; notes: string[]; ticket: string[][]; paid: string };
  film: { alt: string; message: string; play: string; pause: string; replay: string };
  shops: { title: string; text: string; list: (Titled & { piece: Piece })[] };
  steps: { title: string; list: Titled[]; modules: string; installing: string };
  show: (Titled & { points: string[] })[];
  analysis: Titled & { points: string[] };
  modules: Titled & { cta: string };
  daily: Titled & { list: Titled[] };
  lowStock: Piece;
  hardware: Titled & { list: Titled[] };
  languages: Titled;
  price: Titled & { points: string[]; cta: string };
  faq: { title: string; list: Titled[] };
  end: Titled & { cta: string };
  features: { title: string; text: string; groups: Group[]; note: string };
  help: { title: string; text: string; list: { title: string; steps: string[] }[]; more: string; moreText: string; contact: string };
  contact: { title: string; text: string; write: string; name: string; shop: string; subject: string; message: string; send: string; how: string; copy: string; copied: string };
};

export const DAILY_ICONS: LucideIcon[] = [WifiOff, DatabaseBackup, UserCog, Wallet, FileSpreadsheet, Palette];
export const HARDWARE_ICONS: LucideIcon[] = [MonitorSmartphone, Printer, Archive, ScanBarcode, Scale];
export const GROUP_ICONS: Record<string, LucideIcon> = { till: Wallet, stock: Boxes, food: ChefHat, customers: Users, beauty: CalendarDays };

const fr: Site = {
  hero: {
    title: "La caisse faite pour votre commerce",
    text: "Choisissez votre activité, vos modules et votre design. Vous obtenez un logiciel de caisse prêt à installer sur votre PC.",
    start: "Créer ma caisse",
    see: "Voir les fonctionnalités",
    notes: ["Vend même sans internet", "Vous payez une seule fois", "Vos données restent sur votre PC"],
    ticket: [["Café crème", "3.500"], ["Croissant × 2", "4.400"], ["Total", "7.900 DT"]], paid: "Payé",
  },
  film: {
    alt: "Choisir son commerce, ses outils et ses couleurs, cliquer sur « Generate » : le logiciel de caisse est prêt (film en anglais)",
    message: "Votre propre logiciel de caisse, à un clic.",
    play: "Lire le film", pause: "Mettre en pause", replay: "Revoir le film",
  },
  shops: {
    title: "Quel est votre commerce ?",
    text: "Choisissez-le : votre caisse arrive avec les bons modules. Vous ajoutez ou retirez ce que vous voulez.",
    list: [
      { title: "Restaurant", text: "Tables, cuisine, menus",
        piece: { title: "Table 4", lines: [["Couscous × 2", "36.000"], ["Thé à la menthe", "2.500"]], button: "Envoyer en cuisine" } },
      { title: "Fast-food", text: "Comptoir, menus, à emporter",
        piece: { title: "À emporter", lines: [["Menu burger", "18.500"], ["Frites", "4.000"]], button: "Encaisser 22.500" } },
      { title: "Café et bar", text: "Vente rapide, terrasse, fidélité",
        piece: { title: "Carte de fidélité", lines: [["Points", "120"], ["Récompense", "Café offert"]], button: "Utiliser les points" } },
      { title: "Boulangerie", text: "Recettes, fournées, pertes",
        piece: { title: "Fournée du matin", lines: [["Baguettes", "+ 60"], ["Farine", "− 15 kg"]], button: "Produire" } },
      { title: "Boutique", text: "Tailles, couleurs, codes-barres",
        piece: { title: "Robe été", lines: [["Taille M", "4 en stock"], ["Taille L", "2 en stock"]], button: "Ajouter au ticket" } },
      { title: "Pharmacie", text: "Stock, lots, dates de péremption",
        piece: { title: "Vitamine C", lines: [["Lot A12", "11/2027"], ["En stock", "12"]], button: "Racheter" } },
      { title: "Salon de beauté", text: "Rendez-vous et prestations",
        piece: { title: "10 h, Amira", lines: [["Coupe", "30.000"], ["Brushing", "15.000"]], button: "Encaisser 45.000" } },
    ],
  },
  steps: {
    title: "Prête en trois étapes",
    list: [
      { title: "Composez", text: "Indiquez votre activité et choisissez vos modules." },
      { title: "Personnalisez", text: "Prenez un modèle, changez les couleurs, mettez votre logo et déplacez les blocs." },
      { title: "Installez", text: "Téléchargez l'installateur sur votre PC, activez la caisse et vendez." },
    ],
    modules: "Mes modules", installing: "Installation",
  },
  show: [
    { title: "La cuisine suit toute seule", text: "La commande prise en salle arrive à l'écran ou à l'imprimante de la cuisine.", points: ["Poste par poste", "Suppléments et cuissons notés", "Sur place, à emporter, en livraison"] },
    { title: "Un stock qui se tient à jour", text: "Chaque vente, réception ou perte met le stock à jour. Vous savez quoi racheter.", points: ["Alertes de stock faible", "Recettes et prix de revient", "Lots et dates de péremption"] },
    { title: "Le soir, vous savez", text: "Ce que vous avez vendu, ce qui marche, ce qu'il faut racheter. Sans refaire les comptes à la main.", points: ["Recettes du jour, de la semaine, du mois", "Meilleures ventes et alertes de stock", "Clôture de caisse, avec l'écart calculé"] },
  ],
  analysis: { title: "Vos analyses, aussi sur votre téléphone", text: "Envoyez les données de votre caisse et recevez un tableau de bord dans votre espace.", points: ["Heures de pointe", "Produits et catégories qui rapportent", "Rien que vos propres chiffres"] },
  lowStock: { title: "Stock faible", lines: [["Lait", "6"], ["Café en grains", "1,2 kg"]] },
  modules: { title: "Des modules pour chaque métier", text: "Prenez ceux qui vous servent. Les autres n'encombrent pas votre écran.", cta: "Voir le détail" },
  daily: {
    title: "Pensée pour vos journées",
    text: "Ce que vous retrouvez dans chaque caisse, quelle que soit votre activité.",
    list: [
      { title: "Vend sans internet", text: "Une coupure de connexion n'arrête pas la vente. Internet sert à installer et à activer la caisse." },
      { title: "Des copies automatiques", text: "La caisse sauvegarde vos données toute seule. Vous pouvez garder une copie sur une clé USB." },
      { title: "Chacun ses droits", text: "Chaque employé a son compte. Vous décidez des pages qu'il peut ouvrir." },
      { title: "Une caisse qui tombe juste", text: "À la clôture, la caisse calcule le montant attendu dans le tiroir et montre l'écart." },
      { title: "Vos produits en une fois", text: "Importez votre liste depuis Excel ou un fichier CSV, et vérifiez-la avant de valider." },
      { title: "À vos couleurs", text: "Choisissez un modèle, un thème et votre logo, puis placez les blocs comme vous voulez." },
    ],
  },
  hardware: {
    title: "Branchez votre matériel",
    text: "La caisse s'installe sur un PC avec Windows. Ajoutez seulement les appareils dont vous avez besoin.",
    list: [
      { title: "Écran tactile ou souris", text: "Les deux conviennent, avec un clavier à l'écran" },
      { title: "Imprimante à tickets", text: "Pour les clients, et une autre en cuisine si vous voulez" },
      { title: "Tiroir-caisse", text: "Relié à l'imprimante à tickets" },
      { title: "Lecteur de codes-barres", text: "Scannez un article, il s'ajoute au ticket" },
      { title: "Balance", text: "Vente au poids et étiquettes, avec le module Balance" },
    ],
  },
  languages: { title: "En français, en anglais et en arabe", text: "Les écrans, les messages et les tickets changent de langue ensemble. En arabe, tout se lit de droite à gauche." },
  price: {
    title: "Vous achetez votre caisse une fois",
    text: "Pas d'abonnement pour vendre. Le prix dépend de votre commerce : dites-nous ce qu'il vous faut.",
    points: ["Licence à vie pour un PC", "Tous les modules que vous avez choisis", "Vous pouvez composer votre caisse avant d'acheter"],
    cta: "Demander un prix",
  },
  faq: {
    title: "Questions fréquentes",
    list: [
      { title: "Faut-il internet pour vendre ?", text: "Non. Internet sert à télécharger et à activer la caisse. Ensuite elle vend sans connexion." },
      { title: "Sur quel ordinateur l'installer ?", text: "Sur un PC avec Windows, avec une souris ou un écran tactile." },
      { title: "Où sont mes données ?", text: "Sur votre PC. La caisse fait des copies de sauvegarde, que vous pouvez aussi mettre sur une clé USB." },
      { title: "Quel matériel puis-je brancher ?", text: "Une imprimante à tickets, un tiroir-caisse, un lecteur de codes-barres et une balance, selon les modules choisis." },
      { title: "Puis-je changer le design plus tard ?", text: "Oui. Rouvrez votre caisse dans votre espace, modifiez-la, puis téléchargez la nouvelle version." },
      { title: "Puis-je déjà avoir mes produits dans un fichier ?", text: "Oui. La caisse importe une liste de produits depuis Excel ou un fichier CSV." },
    ],
  },
  end: { title: "Votre commerce mérite sa caisse", text: "Créez un compte et voyez votre caisse à l'écran avant de l'installer.", cta: "Créer ma caisse" },
  features: {
    title: "Tout ce que votre caisse sait faire",
    text: "Choisissez seulement ce dont vous avez besoin. Ce que vous ne prenez pas n'apparaît pas à l'écran.",
    note: "Caisse, produits et stock, rapports et utilisateurs sont dans chaque caisse.",
    groups: [
      { id: "till", title: "Caisse", items: [
        { title: "Vente", text: "Encaisser, mettre un ticket en attente, ouvrir et clôturer la caisse" },
        { title: "Rapports", text: "Ventes par période, rapports X et Z, meilleurs produits" },
        { title: "Utilisateurs", text: "Comptes caissiers et gérants, avec des droits par page" },
        { title: "Impression", text: "Tickets de caisse et bons de cuisine, tiroir-caisse" },
        { title: "Sauvegardes", text: "Copies automatiques, sur le PC ou une clé USB" },
      ] },
      { id: "stock", title: "Produits et stock", items: [
        { title: "Produits et stock", text: "Quantités, alertes de rupture, comptage du stock, import Excel" },
        { title: "Codes-barres", text: "Scanner les articles et imprimer des étiquettes" },
        { title: "Fournisseurs", text: "Réceptions de marchandise et montants dus" },
        { title: "Tailles et couleurs", text: "Un stock, un prix et un code-barres par variante" },
        { title: "Lots et péremption", text: "Le premier à périmer est vendu en premier" },
        { title: "Balance", text: "Vente au poids et étiquettes de balance" },
        { title: "Production et recettes", text: "Ingrédients, fournées, pertes et prix de revient" },
      ] },
      { id: "food", title: "Restauration", items: [
        { title: "Tables et salle", text: "Plan de salle, réservations, addition partagée" },
        { title: "Écran cuisine", text: "Les commandes partent en cuisine, poste par poste" },
        { title: "Menus et suppléments", text: "Formules à prix fixe, sauces, cuissons, tailles" },
        { title: "À emporter et livraison", text: "De la prise de commande à la remise" },
      ] },
      { id: "customers", title: "Clients", items: [
        { title: "Fiches clients", text: "Historique d'achats, client sur le ticket" },
        { title: "Fidélité", text: "Points à chaque achat, niveaux et récompenses" },
        { title: "Promotions", text: "Offres automatiques, lots et codes promo" },
      ] },
      { id: "beauty", title: "Rendez-vous", items: [
        { title: "Prestations", text: "Votre catalogue avec durée et prix" },
        { title: "Agenda", text: "Rendez-vous par client, encaissés dans la caisse" },
      ] },
    ],
  },
  help: {
    title: "Aide",
    text: "Les réponses pour démarrer. Tout se fait dans votre espace et dans votre caisse.",
    more: "Vous ne trouvez pas ?",
    moreText: "Écrivez-nous en disant ce que vous voyez à l'écran.",
    contact: "Nous écrire",
    list: [
      { title: "Créer ma caisse", steps: ["Créez un compte, puis ouvrez « Créer une caisse » sur un PC.", "Choisissez votre activité, puis vos modules.", "Choisissez un modèle et un thème, puis changez ce que vous voulez.", "Terminez : votre caisse apparaît dans « Mes caisses »."] },
      { title: "Installer et activer", steps: ["Dans « Mes caisses », cliquez sur « Télécharger ».", "Ouvrez le fichier sur le PC de votre commerce et suivez l'installation.", "Au premier lancement, créez votre compte de gérant, puis saisissez la clé d'activation. Elle est dans « Détails et clé ».", "Internet est nécessaire pour cette étape seulement."] },
      { title: "Ajouter mes produits", steps: ["Dans la caisse, ouvrez « Produits ».", "Ajoutez-les un par un, ou importez un fichier Excel ou CSV.", "Pour un restaurant, indiquez quelles familles partent en cuisine."] },
      { title: "Brancher une imprimante", steps: ["Dans la caisse, ouvrez « Paramètres », puis « Imprimantes et matériel ».", "Cliquez sur « Chercher les imprimantes » et choisissez la vôtre.", "Imprimez une page de test."] },
      { title: "Sauvegarder et changer de PC", steps: ["Dans « Paramètres », ouvrez les sauvegardes et choisissez un dossier ou une clé USB.", "Sur le nouveau PC, installez la caisse et restaurez la copie.", "Contactez-nous pour déplacer la licence."] },
      { title: "Obtenir un tableau de bord d'analyse", steps: ["Dans la caisse, exportez vos données BI.", "Dans votre espace, ouvrez « Mes analyses » puis « Nouvelle demande » et envoyez le fichier.", "Vous êtes prévenu quand le tableau de bord est prêt."] },
    ],
  },
  contact: {
    title: "Contactez-nous",
    text: "Une question, un prix, un problème avec votre caisse ? Écrivez-nous.",
    write: "Votre message", name: "Votre nom", shop: "Votre commerce (optionnel)", subject: "Sujet", message: "Message",
    send: "Ouvrir dans ma messagerie", how: "Votre logiciel de messagerie s'ouvre avec le message prêt à envoyer.",
    copy: "Copier l'adresse", copied: "Adresse copiée",
  },
};

const en: Site = {
  hero: {
    title: "The till made for your shop",
    text: "Pick your activity, your modules and your design. You get till software ready to install on your PC.",
    start: "Create my till", see: "See the features",
    notes: ["Sells even without internet", "You pay once", "Your data stays on your PC"],
    ticket: [["Latte", "3.500"], ["Croissant × 2", "4.400"], ["Total", "7.900 DT"]], paid: "Paid",
  },
  film: {
    alt: "Pick your business, your tools and your colours, click “Generate”: the POS software is ready",
    message: "Make your own POS software, one click away.",
    play: "Play the film", pause: "Pause", replay: "Watch the film again",
  },
  shops: {
    title: "What is your business?",
    text: "Choose it: your till comes with the right modules. Add or remove what you like.",
    list: [
      { title: "Restaurant", text: "Tables, kitchen, set menus",
        piece: { title: "Table 4", lines: [["Couscous × 2", "36.000"], ["Mint tea", "2.500"]], button: "Send to kitchen" } },
      { title: "Fast food", text: "Counter, set menus, takeaway",
        piece: { title: "Takeaway", lines: [["Burger menu", "18.500"], ["Fries", "4.000"]], button: "Pay 22.500" } },
      { title: "Café and bar", text: "Quick sales, terrace, loyalty",
        piece: { title: "Loyalty card", lines: [["Points", "120"], ["Reward", "Free coffee"]], button: "Use the points" } },
      { title: "Bakery", text: "Recipes, batches, losses",
        piece: { title: "Morning batch", lines: [["Baguettes", "+ 60"], ["Flour", "− 15 kg"]], button: "Produce" } },
      { title: "Shop", text: "Sizes, colours, barcodes",
        piece: { title: "Summer dress", lines: [["Size M", "4 in stock"], ["Size L", "2 in stock"]], button: "Add to ticket" } },
      { title: "Pharmacy", text: "Stock, batches, expiry dates",
        piece: { title: "Vitamin C", lines: [["Batch A12", "11/2027"], ["In stock", "12"]], button: "Buy more" } },
      { title: "Beauty salon", text: "Appointments and services",
        piece: { title: "10 am, Amira", lines: [["Haircut", "30.000"], ["Blow-dry", "15.000"]], button: "Pay 45.000" } },
    ],
  },
  steps: {
    title: "Ready in three steps",
    list: [
      { title: "Compose", text: "Say what your activity is and choose your modules." },
      { title: "Personalise", text: "Take a template, change the colours, add your logo and move the blocks." },
      { title: "Install", text: "Download the installer on your PC, activate the till and sell." },
    ],
    modules: "My modules", installing: "Installing",
  },
  show: [
    { title: "The kitchen keeps up by itself", text: "The order taken in the room reaches the kitchen's screen or printer.", points: ["Station by station", "Extras and cooking noted", "Eat in, takeaway, delivery"] },
    { title: "Stock that keeps itself up to date", text: "Every sale, delivery or loss updates the stock. You know what to buy.", points: ["Low-stock alerts", "Recipes and cost prices", "Batches and expiry dates"] },
    { title: "In the evening, you know", text: "What you sold, what works, what to buy. Without doing the sums again by hand.", points: ["Takings of the day, week and month", "Best sellers and stock alerts", "Till closing, with the difference worked out"] },
  ],
  analysis: { title: "Your analyses, on your phone too", text: "Send your till's data and get a dashboard in your space.", points: ["Peak hours", "Products and categories that earn", "Your own figures only"] },
  lowStock: { title: "Low stock", lines: [["Milk", "6"], ["Coffee beans", "1.2 kg"]] },
  modules: { title: "Modules for every trade", text: "Take the ones you need. The others don't clutter your screen.", cta: "See the details" },
  daily: {
    title: "Made for your working day",
    text: "What you find in every till, whatever your activity.",
    list: [
      { title: "Sells without internet", text: "A lost connection doesn't stop sales. Internet is for installing and activating the till." },
      { title: "Automatic copies", text: "The till backs up your data by itself. You can keep a copy on a USB stick." },
      { title: "Rights for each person", text: "Each employee has an account. You decide which pages they can open." },
      { title: "A drawer that adds up", text: "At closing, the till works out the cash expected in the drawer and shows the difference." },
      { title: "Your products in one go", text: "Import your list from Excel or a CSV file, and check it before you confirm." },
      { title: "In your colours", text: "Choose a template, a theme and your logo, then place the blocks as you like." },
    ],
  },
  hardware: {
    title: "Plug in your hardware",
    text: "The till installs on a Windows PC. Add only the devices you need.",
    list: [
      { title: "Touch screen or mouse", text: "Both work, with an on-screen keyboard" },
      { title: "Receipt printer", text: "For customers, and another in the kitchen if you like" },
      { title: "Cash drawer", text: "Connected to the receipt printer" },
      { title: "Barcode scanner", text: "Scan an item and it goes on the ticket" },
      { title: "Scale", text: "Sales by weight and labels, with the Scale module" },
    ],
  },
  languages: { title: "In French, English and Arabic", text: "Screens, messages and tickets change language together. In Arabic, everything reads from right to left." },
  price: {
    title: "You buy your till once",
    text: "No subscription to sell. The price depends on your shop: tell us what you need.",
    points: ["Lifetime licence for one PC", "All the modules you chose", "Compose your till before you buy"],
    cta: "Ask for a price",
  },
  faq: {
    title: "Frequent questions",
    list: [
      { title: "Do I need internet to sell?", text: "No. Internet is for downloading and activating the till. After that it sells offline." },
      { title: "Which computer does it need?", text: "A Windows PC, with a mouse or a touch screen." },
      { title: "Where is my data?", text: "On your PC. The till makes backups, which you can also put on a USB stick." },
      { title: "What can I plug in?", text: "A receipt printer, a cash drawer, a barcode scanner and a scale, depending on your modules." },
      { title: "Can I change the design later?", text: "Yes. Open your till again in your space, change it, then download the new version." },
      { title: "My products are already in a file. Can I use it?", text: "Yes. The till imports a product list from Excel or a CSV file." },
    ],
  },
  end: { title: "Your shop deserves its own till", text: "Create an account and see your till on screen before you install it.", cta: "Create my till" },
  features: {
    title: "Everything your till can do",
    text: "Choose only what you need. What you leave out never shows on screen.",
    note: "Till, products and stock, reports and users are in every till.",
    groups: [
      { id: "till", title: "Till", items: [
        { title: "Sales", text: "Take payments, park a ticket, open and close the till" },
        { title: "Reports", text: "Sales by period, X and Z reports, best sellers" },
        { title: "Users", text: "Cashier and manager accounts, with rights per page" },
        { title: "Printing", text: "Receipts and kitchen tickets, cash drawer" },
        { title: "Backups", text: "Automatic copies, on the PC or a USB stick" },
      ] },
      { id: "stock", title: "Products and stock", items: [
        { title: "Products and stock", text: "Quantities, low-stock alerts, stock counts, Excel import" },
        { title: "Barcodes", text: "Scan items and print labels" },
        { title: "Suppliers", text: "Goods received and amounts owed" },
        { title: "Sizes and colours", text: "A stock, a price and a barcode per variant" },
        { title: "Batches and expiry", text: "The first to expire is sold first" },
        { title: "Scale", text: "Sales by weight and scale labels" },
        { title: "Production and recipes", text: "Ingredients, batches, losses and cost prices" },
      ] },
      { id: "food", title: "Food service", items: [
        { title: "Tables and floor plan", text: "Floor plan, bookings, split bill" },
        { title: "Kitchen screen", text: "Orders go to the kitchen, station by station" },
        { title: "Set menus and extras", text: "Fixed-price menus, sauces, cooking, sizes" },
        { title: "Takeaway and delivery", text: "From order to handover" },
      ] },
      { id: "customers", title: "Customers", items: [
        { title: "Customer records", text: "Purchase history, customer on the ticket" },
        { title: "Loyalty", text: "Points on every purchase, levels and rewards" },
        { title: "Promotions", text: "Automatic offers, bundles and coupon codes" },
      ] },
      { id: "beauty", title: "Appointments", items: [
        { title: "Services", text: "Your catalogue with duration and price" },
        { title: "Diary", text: "Appointments per customer, paid at the till" },
      ] },
    ],
  },
  help: {
    title: "Help", text: "Answers to get started. Everything happens in your space and in your till.",
    more: "Can't find it?", moreText: "Write to us and say what you see on screen.", contact: "Write to us",
    list: [
      { title: "Create my till", steps: ["Create an account, then open “Create a till” on a PC.", "Choose your activity, then your modules.", "Choose a template and a theme, then change what you like.", "Finish: your till appears in “My tills”."] },
      { title: "Install and activate", steps: ["In “My tills”, click “Download”.", "Open the file on your shop's PC and follow the installer.", "The first time, create your manager account, then type the activation key. It is in “Détails et clé”.", "Internet is needed for this step only."] },
      { title: "Add my products", steps: ["In the till, open “Products”.", "Add them one by one, or import an Excel or CSV file.", "For a restaurant, say which families go to the kitchen."] },
      { title: "Connect a printer", steps: ["In the till, open “Settings”, then “Printers and hardware”.", "Search for printers and choose yours.", "Print a test page."] },
      { title: "Back up and change PC", steps: ["In “Settings”, open the backups and choose a folder or a USB stick.", "On the new PC, install the till and restore the copy.", "Contact us to move the licence."] },
      { title: "Get an analysis dashboard", steps: ["In the till, export your BI data.", "In your space, open “My analysis”, then “New request”, and send the file.", "You are told when the dashboard is ready."] },
    ],
  },
  contact: {
    title: "Contact us", text: "A question, a price, a problem with your till? Write to us.",
    write: "Your message", name: "Your name", shop: "Your shop (optional)", subject: "Subject", message: "Message",
    send: "Open in my e-mail app", how: "Your e-mail app opens with the message ready to send.", copy: "Copy the address", copied: "Address copied",
  },
};

export const siteText = (language: string): Site => (language.startsWith("en") ? en : fr);
