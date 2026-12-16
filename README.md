# Agora Stanislas Hub

@project:be0504e7-ecdf-4ce1-81ee-13479a36de7e:"Foro Agora v2" in the same design system as foro agora, create a page for the BDE in stanislas cannes. we will use it for surveys, decision making among students, displaying info, informing, organizing parties and the after classes, some fun perks... etc. change colors from foro agora to adapt to the theme, but use the same design system. for now keep it simple but editable: we'll add features later on. i already bought a domain so i'll make sure to conect it asap

This project was built with [Lovable](https://lovable.dev).

## Architecture backend

Le backend est prévu pour Supabase (PostgreSQL, Auth et RLS). La migration
[`supabase/migrations/20261007160000_bde_platform.sql`](./supabase/migrations/20261007160000_bde_platform.sql)
crée les profils, sondages, formulaires, radar de bien-être et forum. Les tables
de votes et de modération sont réservées aux administrateurs ; les vues
`poll_results`, `public_forum_posts` et `public_forum_comments` sont les seules
surfaces publiques utiles.

Variables frontend :

```sh
VITE_SUPABASE_URL=https://<projet>.supabase.co
VITE_SUPABASE_ANON_KEY=<clé-anon>
```

Le client Auth est disponible dans
[`src/lib/supabase.ts`](./src/lib/supabase.ts). Les exports administrateurs CSV/XLSX
sont fournis par [`src/lib/admin-exports.ts`](./src/lib/admin-exports.ts) et
doivent être appelés depuis une session portant le rôle `admin`.

### Galerie Google Drive

Déployer [`supabase/functions/gallery/index.ts`](./supabase/functions/gallery/index.ts)
comme Edge Function et partager le dossier Drive avec le compte de service en
lecture seule. Configurer `GOOGLE_DRIVE_FOLDER_ID`,
`GOOGLE_SERVICE_ACCOUNT_EMAIL` et `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` dans les
secrets Supabase. La fonction utilise un jeton OAuth signé, ne renvoie que les
fichiers image du dossier et garde une réponse en cache cinq minutes.

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/b49dea92-cb82-4860-85e3-dea80e55687b).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

---

## Author

Built by **[Juan Ignacio Ramos](https://juanignacioramos.com)** — aspiring aerospace engineer from Montevideo, Uruguay (CPGE MPSI at Lycée Stanislas Cannes, France), Advanced Space Academy Scholar, French BAC Mention Très Bien graduate, MUN Secretary General, and builder of aerospace, civic tech, and software projects.

- Website: [juanignacioramos.com](https://juanignacioramos.com)
- GitHub: [@ignacioramooos](https://github.com/ignacioramooos)
- LinkedIn: [linkedin.com/in/juanignacioramos1](https://www.linkedin.com/in/juanignacioramos1/)
