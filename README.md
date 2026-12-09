# Nova Paie — Logiciel de paie & RH (Côte d'Ivoire)

Application web multi-sociétés de gestion de la paie et des RH : Next.js 16 · Prisma 7 · PostgreSQL · Clerk.

> **Avertissement.** Tous les taux, plafonds et barèmes fournis (CNPS, ITS, CMU, majorations d'heures supplémentaires, ancienneté…) sont des **valeurs d'initialisation indicatives**. Ils doivent être validés par un expert paie ivoirien (CNPS, DGI, Code du travail, convention collective) avant tout usage réel. Ils sont stockés en base, versionnés par date d'effet et modifiables dans **Paramètres › Paramètres légaux** : aucun redéploiement n'est nécessaire pour les changer.

## Démarrage

```bash
npm install                       # génère aussi le client Prisma
cp .env.example .env              # puis renseigner les variables ci-dessous
npm run db:migrate                # applique les migrations (crée les tables et triggers)
npm run db:seed                   # optionnel : « Société Démo SARL », 12 salariés
npm run dev
```

### Variables d'environnement

| Variable | Rôle |
| --- | --- |
| `DATABASE_URL` | Connexion PostgreSQL |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clés Clerk |
| `DATA_ENCRYPTION_KEY` | 32 octets aléatoires en base64 (`openssl rand -base64 32`) — chiffrement AES-256-GCM des IBAN |

### Configuration Clerk

Clerk gère uniquement l'**authentification**. Les organisations Clerk ne sont pas utilisées : créez une application Clerk, copiez les deux clés dans `.env`, et fixez `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/home` (voir `.env.example`).

### Accès, rôles et validation

1. Après l'inscription, chaque personne remplit le formulaire d'**intégration** (`/onboarding`) : nom complet, compagnie, contact, rôle souhaité.
2. **Compagnie inconnue, ou sans administrateur** : elle est créée (plan de paie et paramètres légaux par défaut) et la personne en devient **Administrateur** immédiatement.
3. **Compagnie existante** : la demande reste **en attente**. La personne attend sur `/onboarding` (vérification automatique toutes les 8 s) jusqu'à ce qu'un administrateur la valide dans **Paramètres › Utilisateurs et rôles › Demandes d'accès** (il confirme le rôle et peut lier la fiche salarié). Une demande refusée peut être renvoyée.
Les comptes applicatifs sont le modèle Prisma `User` (lié à Clerk). Le **rôle** (`Role`) est porté par `Membership` : un utilisateur a un rôle par compagnie (Administrateur, Gestionnaire de paie, Responsable RH, Manager, Salarié).

4. Une fois validée, la personne est redirigée vers la page de son rôle :

| Rôle | Page d'accueil |
| --- | --- |
| Administrateur | `/admin` |
| Gestionnaire de paie | `/gestionnaire` |
| Responsable RH | `/responsablerh` |
| Manager | `/manager` |
| Salarié | `/employee` |

`/home` envoie vers la bonne page selon le rôle. Les droits sont contrôlés côté serveur à chaque page, action et route.

Créer (ou réparer) un administrateur sans passer par le formulaire :

```bash
npm run admin:provision -- adresse@exemple.com "Nom de la compagnie"
```

Le script crée l'utilisateur Clerk (e-mail vérifié, sans mot de passe) s'il n'existe pas, puis lui donne un accès **Administrateur actif** à la compagnie. Il est rejouable sans effet de bord.

## Tests

```bash
npm test                          # moteur de paie (fonction pure, 25 tests de référence)
npm run typecheck && npm run lint

# Intégration sur une vraie base (jamais sur la base de travail : le journal d'audit est en ajout seul)
createdb nova_paie_test
DATABASE_URL=postgresql://localhost:5432/nova_paie_test npx prisma migrate deploy
DATABASE_URL=postgresql://localhost:5432/nova_paie_test npm run test:e2e
```

Le test d'intégration vérifie les bulletins de référence, l'idempotence du recalcul, les verrous de période clôturée, l'immutabilité du journal d'audit et la performance (500 bulletins en ~1 s).

## Ce qui est implémenté (périmètre P1 / MVP)

- **Multi-sociétés et multi-utilisateurs**, 5 rôles, isolation par `organizationId` sur toutes les requêtes.
- **Dossier salarié** : fiche, contrats, avenants (historique salarial), personnes à charge, parts fiscales, import CSV/Excel avec rapport d'erreurs, export Excel, IBAN chiffré.
- **Plan de paie** : rubriques de gain/retenue configurables (imposable, soumis CNPS, plafond d'exonération, avantage en nature, heures supplémentaires).
- **Paramètres légaux versionnés** : taux et plafonds, barème ITS, réductions pour charges de famille, chacun avec date d'effet et source.
- **Moteur de calcul** (`packages/payroll-engine`) : fonction pure `calculate(contexte, règles)` en `Decimal`, arrondi au franc par ligne, détail base / taux / montant de chaque ligne. Ancienneté, heures supplémentaires, CNPS (retraite, prestations familiales, maternité, accident du travail), CMU, ITS, taxes patronales.
- **Variables mensuelles** : grille de saisie dense au clavier, collage depuis Excel, brouillon local conservé en cas de coupure de connexion.
- **Cycle de paie** : ouverte → calculée → validée → clôturée, avec contrôles automatiques (net négatif, variation > 30 %, absence de contrat, erreur de calcul…) et verrouillage de la période clôturée **au niveau base de données**.
- **Bulletins** : explication ligne à ligne avec rejeu du calcul, PDF individuel et par lot, livre de paie, journal de paie, export Excel.
- **Journal d'audit** non modifiable (triggers PostgreSQL), consultable par les administrateurs.
- **Espace salarié** (`/me`) : bulletins validés en PDF.

## Hors périmètre actuel (tables prévues, écrans à venir)

P2 : congés/absences (tables `Leave*`, `Absence`), exports CNPS/DGI, fichier de virement bancaire, écritures SYSCOHADA, prêts/avances (table `Loan`), saisies sur salaire, solde de tout compte, simulations, bulletins rectificatifs (création), tâches en arrière-plan, envoi par e-mail.
P3 : pointage, recrutement, tableaux de bord avancés, intégrations, application mobile.
Exclus : télédéclaration directe, multi-pays, comptabilité complète.

## Écarts par rapport au cadrage

- Application Next.js unique à la racine (pas de monorepo `apps/web`) ; seul le moteur est un paquet de workspace (`packages/payroll-engine`) pour rester testable seul.
- Prisma à la racine (`prisma/`) plutôt qu'un paquet `db`.
- Composants d'interface écrits à la main (style shadcn) ; pas de TanStack Table.
- Isolation multi-société applicative (filtre `organizationId` systématique) ; pas de Row-Level Security PostgreSQL.
- Pas de tâches de fond : le calcul de 500 bulletins prend ~1 s, il est exécuté dans la requête.
