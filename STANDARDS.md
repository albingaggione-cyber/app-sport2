# Standards d'AT coach

Le niveau à ne pas faire baisser. Chaque ligne se vérifie. Choisis le 22/12/2026.

## Qualité

1. **Parcours essentiels testés** : données, montre, propositions du coach, Forme, relais, règles du club. Vérifier : `npm test`. Un parcours essentiel nouveau ou réparé arrive avec son test.
2. **Aucun échec silencieux sur les données** : une lecture ou un enregistrement raté se voit, et n'écrase jamais ce qui existe.
3. **Réunir n'efface pas** : deux appareils d'un même compte se réunissent depuis leur dernier point commun ; dans le doute, on garde les deux (`src/lib/fusion.ts`). Un champ ajouté à `AppData` y est classé : partagé, ou propre à l'appareil.
4. **Rien ne part sans vérification** : `npx tsc --noEmit` et `npm test` passent avant chaque APK et chaque mise en ligne (workflows).
5. **Lisible par tous** : chaque bouton a un rôle et un nom pour les lecteurs d'écran (`accessibilityRole`).
6. **Consignes à jour** : README, AGENTS.md et ce fichier ne citent ni commande morte ni écran disparu.

## Sécurité

1. **Aucune clé ni code d'accès dans le dépôt**, qui est public. Les secrets restent dans GitHub et Cloudflare.
2. **Dépense plafonnée par personne** : toute réponse de Claude passée par le relais est comptée.
3. **Le relais n'accepte que ce que l'app envoie** : une option, un outil ou un modèle nouveau s'ajoute dans `relay/index.js` et dans `src/lib/coachAccess.ts`, avec un test. Comptes sans choix de modèle : le grand modèle n'est appelé qu'avec un motif (`client('sante' | 'code' | 'cap')`), sinon le relais refuse.
4. **Dépendances** : `npm audit --omit=dev` relu avant chaque ouverture à de nouvelles personnes ; aucune faille haute atteignable dans l'app livrée.
5. **Données de santé** : accord demandé avant tout envoi au coach et avant tout enregistrement dans le compte, retirable ; « Effacer toutes mes données » efface tout l'appareil.
6. **Chacun chez soi** : aucune route du relais ne rend les données d'un autre, même à l'admin (qui crée les codes : l'accord le dit).
   Un jeton de connexion (Epeak, Intervals.icu) ne s'écrit que chiffré sur le serveur, et seulement avec l'accord de la personne. Un rôle se vérifie dans `relay/comptes.js`, jamais seulement à l'écran, avec un test.

## Performance

1. **Coach** : quelque chose de nouveau s'affiche dès que Claude commence à écrire, jamais seulement à la fin.
2. **Écrans web** : moins de 3 s à l'ouverture avec un an de données et un processeur ralenti 4 fois.
3. **Poids web à l'ouverture** : moins de 450 Ko compressés (`entry` + `__common`).
4. **Saisie dans le chat** : moins de 50 ms par lettre, même après 150 échanges (même processeur ralenti).
5. **Coût** : une consigne ou un outil ajouté au coach se paie à chaque message ; le mesurer avec le banc d'essai avant de le garder.
