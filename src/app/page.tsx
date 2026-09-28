import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Scissors,
  Ruler,
  Layers,
  PenTool,
  FileCheck2,
  Cog,
  PackageCheck,
  Truck,
  Phone,
  Mail,
  MapPin,
  LogIn,
} from "lucide-react";

export const metadata: Metadata = {
  title: "CHIP7 — Formes de découpe sur mesure",
  description:
    "CHIP7 conçoit et fabrique des formes de découpe pour l'emballage et le cartonnage : découpe, rainage, perforation et éjection.",
};

// Coordonnées affichées sur le site — à compléter
const CONTACT = {
  telephone: "À compléter",
  email: "À compléter",
  adresse: "À compléter",
};

const services = [
  {
    icon: Scissors,
    titre: "Formes de découpe",
    texte: "Formes à plat fabriquées sur mesure selon vos fichiers, pour tous types de machines.",
  },
  {
    icon: Ruler,
    titre: "Rainage & perforation",
    texte: "Filets coupants, rainants et perforants posés au millimètre pour un pliage net.",
  },
  {
    icon: Layers,
    titre: "Mousses d'éjection",
    texte: "Caoutchoucs et mousses adaptés à votre carton pour une éjection régulière.",
  },
  {
    icon: PenTool,
    titre: "Étude technique",
    texte: "Contrôle de vos fichiers, effet miroir et contours préparés par notre service technique.",
  },
];

const etapes = [
  { icon: FileCheck2, titre: "Réception", texte: "Vous envoyez votre fichier, nous établissons le devis." },
  { icon: PenTool, titre: "Service technique", texte: "Vérification et préparation du tracé." },
  { icon: Cog, titre: "Production", texte: "Découpe du bois, pose des filets et des mousses." },
  { icon: PackageCheck, titre: "Contrôle", texte: "Vérification finale avant expédition." },
  { icon: Truck, titre: "Livraison", texte: "Enlèvement ou livraison chez vous." },
];

function AccesApp({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/app"
      className={`inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${className}`}
    >
      <LogIn className="h-4 w-4" />
      Accéder à l&apos;application
    </Link>
  );
}

export default function SitePage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Barre CMJN */}
      <div className="flex h-1.5" aria-hidden>
        <span className="flex-1 bg-[#00A4E4]" />
        <span className="flex-1 bg-[#E4007F]" />
        <span className="flex-1 bg-[#E9C400]" />
        <span className="flex-1 bg-[#1C1B1B]" />
      </div>

      {/* En-tête */}
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="container flex h-16 items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-[#00658e] to-[#b40063]">
              <Scissors className="h-5 w-5 text-white" />
            </span>
            <span className="text-lg font-bold tracking-tight">CHIP7</span>
          </Link>
          <nav className="hidden items-center gap-8 text-sm font-medium text-muted-foreground md:flex">
            <a href="#services" className="hover:text-foreground">Services</a>
            <a href="#processus" className="hover:text-foreground">Processus</a>
            <a href="#contact" className="hover:text-foreground">Contact</a>
          </nav>
          <AccesApp className="px-4 py-2" />
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden bg-gradient-to-br from-[#00658e] via-[#00658e] to-[#b40063] text-white">
          <div className="container grid gap-10 py-20 md:py-28 lg:grid-cols-5 lg:items-center">
            <div className="lg:col-span-3">
              <p className="mb-4 inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider">
                Formes de découpe sur mesure
              </p>
              <h1 className="text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">
                La forme de découpe précise, livrée dans les délais.
              </h1>
              <p className="mt-5 max-w-xl text-lg text-white/80">
                CHIP7 conçoit et fabrique vos formes de découpe pour l&apos;emballage et le
                cartonnage : découpe, rainage, perforation et éjection, du fichier à la livraison.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href="#contact"
                  className="inline-flex items-center gap-2 rounded-md bg-white px-5 py-3 text-sm font-semibold text-[#00658e] transition-colors hover:bg-white/90"
                >
                  Demander un devis
                  <ArrowRight className="h-4 w-4" />
                </a>
                <Link
                  href="/app"
                  className="inline-flex items-center gap-2 rounded-md border border-white/40 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  <LogIn className="h-4 w-4" />
                  Accéder à l&apos;application
                </Link>
              </div>
            </div>
            <div className="hidden lg:col-span-2 lg:block" aria-hidden>
              <div className="rounded-2xl bg-white/10 p-6 backdrop-blur">
                <div className="grid grid-cols-2 gap-3">
                  {services.map((s) => (
                    <div key={s.titre} className="rounded-xl bg-white/10 p-4">
                      <s.icon className="h-6 w-6" />
                      <p className="mt-3 text-sm font-semibold">{s.titre}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Services */}
        <section id="services" className="scroll-mt-20 py-20">
          <div className="container">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight">Nos services</h2>
              <p className="mt-3 text-muted-foreground">
                Tout ce qu&apos;il faut pour transformer votre tracé en outil de production.
              </p>
            </div>
            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {services.map((s) => (
                <div
                  key={s.titre}
                  className="rounded-xl bg-card p-6 shadow-level-1 transition-shadow hover:shadow-level-1-hover"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary-container text-primary-container-foreground">
                    <s.icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 font-semibold">{s.titre}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{s.texte}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Processus */}
        <section id="processus" className="scroll-mt-20 border-y bg-card py-20">
          <div className="container">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight">Comment ça se passe</h2>
              <p className="mt-3 text-muted-foreground">
                Chaque commande suit le même parcours, suivi étape par étape.
              </p>
            </div>
            <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
              {etapes.map((e, i) => (
                <li key={e.titre} className="relative">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary-container text-sm font-bold text-secondary-container-foreground">
                      {i + 1}
                    </span>
                    <e.icon className="h-5 w-5 text-muted-foreground" />
                  </div>
                  <h3 className="mt-4 font-semibold">{e.titre}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{e.texte}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Contact */}
        <section id="contact" className="scroll-mt-20 py-20">
          <div className="container grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">Un projet ? Parlons-en.</h2>
              <p className="mt-3 text-muted-foreground">
                Envoyez-nous votre fichier et vos contraintes : nous revenons vers vous avec un devis.
              </p>
              <ul className="mt-8 space-y-4">
                <li className="flex items-center gap-3">
                  <Phone className="h-5 w-5 text-primary" />
                  <span>{CONTACT.telephone}</span>
                </li>
                <li className="flex items-center gap-3">
                  <Mail className="h-5 w-5 text-primary" />
                  <span>{CONTACT.email}</span>
                </li>
                <li className="flex items-center gap-3">
                  <MapPin className="h-5 w-5 text-primary" />
                  <span>{CONTACT.adresse}</span>
                </li>
              </ul>
            </div>
            <div className="cmyk-border-top rounded-xl bg-card p-8 shadow-level-2">
              <h3 className="text-lg font-semibold">Espace équipe</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Commandes, devis, clients et finances : connectez-vous à l&apos;application de gestion CHIP7.
              </p>
              <AccesApp className="mt-6 w-full" />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t py-8">
        <div className="container flex flex-col items-center justify-between gap-3 text-sm text-muted-foreground sm:flex-row">
          <p>© {new Date().getFullYear()} CHIP7 — Formes de découpe</p>
          <Link href="/app" className="hover:text-foreground">
            Accès application →
          </Link>
        </div>
      </footer>
    </div>
  );
}
