import { LockKeyhole } from "lucide-react";
import styles from "./RecruitmentDossierUnavailable.module.css";

export function RecruitmentDossierUnavailable() {
  return (
    <main className={styles.page}>
      <section>
        <span className={styles.mark}>KLIQUE</span>
        <LockKeyhole aria-hidden />
        <p>Dossier privé</p>
        <h1>Ce lien n’est plus disponible.</h1>
        <p className={styles.copy}>
          Son accès a pu expirer, être interrompu après un changement d’autorisation
          ou être révoqué par l’agence. Aucune information confidentielle n’est affichée.
        </p>
        <p className={styles.help}>Contactez directement l’agence qui vous a transmis le lien.</p>
      </section>
    </main>
  );
}
