import { redirect } from "next/navigation";

/** Une commande naît d'un devis accepté : la création se fait depuis « Devis ». */
export default function NouvelleCommandePage() {
  redirect("/app/devis/nouveau");
}
