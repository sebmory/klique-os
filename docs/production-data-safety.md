# Sécurité des données de production

## Cibles et identités

- **Clerk** fournit les identités. Utiliser une instance/profil de test pour les essais.
- **Neon** est la source PostgreSQL. `DATABASE_URL` est la variable canonique;
  `POSTGRES_DATABASE_URL` et `POSTGRES_URL` restent des aliases de compatibilité.
  Ne pas modifier les valeurs injectées par Vercel.
- **Google Sheets** reste une source métier externe: tester avec un classeur/profil
  dédié, jamais avec des données personnelles de production.

En Production, le helper central refuse une cible non-Neon, une base autre que
`neondb`, des aliases visant des cibles différentes, ou une branche connue
inattendue. Les attentes peuvent être explicitées avec
`KLIQUE_POSTGRES_EXPECTED_HOSTNAME`, `KLIQUE_POSTGRES_EXPECTED_DATABASE` et
`KLIQUE_POSTGRES_EXPECTED_BRANCH` (`NEON_BRANCH_NAME` fournit la branche observée).
`KLIQUE_POSTGRES_EXPECTED_ENVIRONMENT` peut aussi verrouiller `VERCEL_ENV`.
Les résumés n'affichent ni URL, ni identifiant, ni secret.

Les modules Agent utilisent le même résolveur et acceptent donc `DATABASE_URL`,
`POSTGRES_DATABASE_URL` ou `POSTGRES_URL`, dans cet ordre. Les contrôles de
cible Production restent identiques pour tous les aliases configurés.

## E-mails transactionnels Agent

L'envoi des consentements externes exige les variables serveur suivantes :

- `KLIQUE_TRANSACTIONAL_EMAIL_PROVIDER=brevo` ;
- `BREVO_API_KEY` ;
- `KLIQUE_TRANSACTIONAL_EMAIL_FROM_EMAIL` ;
- `KLIQUE_TRANSACTIONAL_EMAIL_FROM_NAME` (facultative) ;
- `KLIQUE_TRANSACTIONAL_EMAIL_REPLY_TO_EMAIL` et
  `KLIQUE_TRANSACTIONAL_EMAIL_REPLY_TO_NAME` (facultatives).
- `KLIQUE_TRANSACTIONAL_EMAIL_LOGO_URL` (facultative, URL HTTPS publique du
  logo officiel ; le wordmark texte KLIQUE est utilisé sinon).

Le domaine expéditeur doit être validé chez Brevo avant activation. L'UUID de
l'outbox est transmis comme clé d'idempotence. Le traitement immédiat via
`after()` reste best-effort ; l'outbox, le Cron quotidien et les retries
constituent le mécanisme durable. Aucun destinataire, lien de consentement,
contenu, jeton ou secret ne doit être écrit dans les logs.

Les agences Agent peuvent être `public` ou `private`. Une agence privée reste
accessible à ses memberships actifs, mais elle n'est jamais renvoyée dans
l'annuaire Athlète et ne peut pas recevoir de demande spontanée initiée par un
athlète. La valeur par défaut de migration reste `public` pour préserver le
comportement des agences existantes ; l'interface Admin propose `private` par
défaut lors de la création d'un pilote.

Pour un Owner disposant déjà d'un compte Clerk, l'invitation utilise un jeton
aléatoire à durée limitée, stocké uniquement sous forme de hash. L'acceptation
exige une action POST explicite depuis un compte authentifié possédant l'adresse
invitée et vérifiée. Elle ajoute uniquement le membership Agent et ne modifie ni
`user_access`, ni les rôles Clerk existants.

## Écritures opérateur

`scripts/reconcile-athlete-access.ts` et
`scripts/regularize-creative-missions.ts` sont en **dry-run par défaut**.
L'écriture exige `--apply`; une confirmation est demandée uniquement dans un
terminal interactif (`--yes` permet une automatisation déjà contrôlée). Toute
incohérence de cible bloque avant l'écriture, exécutée atomiquement.

Pour les tests, combiner profils Clerk de test, branche Neon de test et Sheets de
test. Les suites PostgreSQL existantes conservent leurs variables dédiées et ne
doivent jamais pointer vers Production. L'outil de régularisation est idempotent:
examiner d'abord son résumé dry-run, puis seulement relancer avec `--apply`.
