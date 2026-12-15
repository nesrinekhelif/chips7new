import { redirect } from "next/navigation";

// Ancienne adresse : le suivi technique et atelier est un onglet du Pipeline
export default function AtelierPage() {
  redirect("/app/kanban?onglet=atelier");
}
