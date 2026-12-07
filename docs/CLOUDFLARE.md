# Deploy op Cloudflare Workers

## GitHub verbinden

Maak bij Cloudflare Workers & Pages een Worker met Git-integratie voor `giannismarleotech/crm-het-verkoopbureau`, branch `main`.

| Instelling | Waarde |
| --- | --- |
| Root directory | `/` |
| Build command | `npm run build` |
| Deploy command | `npm run deploy` |
| Node | `24` (ook vastgelegd in `.node-version`) |
| Worker name | `crm-het-verkoopbureau` |

Gebruik Workers, geen Pages static export. De build maakt `dist/server/wrangler.json` inclusief assets. De GitHub-workflow bouwt en valideert zonder accountgeheimen; deze publiceert niet automatisch zelf. Cloudflare's Git-integratie verzorgt de publicatie.

## Beveiligde toegang instellen

1. Maak een Cloudflare Access self-hosted application voor het domein van deze Worker. Bij een workers.dev-domein activeer je Access voor die Worker; bij een eigen domein beveilig je de volledige hostname.
2. Sta alleen de gewenste e-mailadressen toe met een Allow-policy. Kies je loginprovider of e-mailcode.
3. Kopieer het teamdomein (bijvoorbeeld `jouwteam.cloudflareaccess.com`) en Application Audience (AUD) naar Worker Settings → Variables and Secrets:

| Runtimewaarde | Type | Waarde |
| --- | --- | --- |
| `ACCESS_TEAM_DOMAIN` | Text | Je eigen teamdomein, zonder `https://` |
| `ACCESS_AUD` | Text | AUD van deze Access-applicatie |
| `HVB_BACKEND_URL` | Text | Al opgenomen in `wrangler.jsonc` |
| `HVB_BACKEND_TOKEN` | Secret | Nieuwe servercredential, zie hieronder |

Deze waarden horen bij de Worker-runtime, niet alleen bij build variables. `keep_vars` bewaart dashboardvariabelen bij nieuwe deployments. Zonder correcte configuratie toont de Worker een 503-installatiemelding. Zonder geldige Access-login wordt toegang geweigerd. Ook een directe aanvraag met vervalste gebruikersheaders krijgt geen toegang.

## Eigen backendcredential installeren

De Supabase-backend is al aanwezig op project `nyeovdpntczfsnykyhrv`. Gebruik geen Supabase service-role key in Cloudflare of browsercode. De Worker heeft zijn eigen servercredential nodig.

Na de eerste Worker-deployment, op je eigen computer met Node 24:

```sh
npm ci
npx wrangler login
node scripts/provision-worker-key.mjs
```

Het script genereert een willekeurige sleutel en stuurt deze via stdin rechtstreeks naar Wrangler Secrets. Het toont alleen SQL met een SHA-256-hash. Voer die SQL uit in de SQL Editor van het bovengenoemde Supabase-project. Er wordt een nieuwe sleutel toegevoegd; bestaande hosting blijft werken. Bewaar geen plaintext credential in GitHub of screenshots. Als de SQL niet is uitgevoerd, weigert de backend deze nieuwe sleutel.

## Controleren

- Open je beveiligde Worker-URL en log in via Access.
- Schakel van voorbeeldgegevens naar eigen gegevens. Maak een testklant, herlaad en controleer of deze blijft bestaan. Verwijder vervolgens je testklant.
- De voorbeeldmodus schrijft uitsluitend naar werkgeheugen. Live gegevens staan in Supabase.
- Gebruikers hebben afzonderlijke werkruimtes. Medewerkerfiches zijn nog geen gedeelde rollen of accountuitnodigingen.
- De nieuwe Access-identiteit verschilt van de oorspronkelijke ChatGPT-identiteit. Bestaande gegevens op de oorspronkelijke Sites-publicatie verschijnen daardoor niet automatisch in deze werkruimte. Een eventuele eigenaarmigratie moet expliciet worden uitgevoerd met een backup en verificatie van beide identiteiten.

## Lokale controles

```sh
npm ci
npm run check
npm test
npm run build
npm run deploy:check
```

`npm run dev` laat de voorbeeldinterface zien; echte API-aanvragen krijgen lokaal geen nagebootste identiteit. `npm run deploy:check` controleert de volledige Worker zonder te publiceren. SIP-telefonie vereist nog een provider; de browserbelknop blijft uitgeschakeld tot de integratie echt beschikbaar is.
