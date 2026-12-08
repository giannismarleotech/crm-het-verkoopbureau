# HVB Call OS — Het Verkoopbureau

Eigen CRM en outboundwerkplek, in de huisstijl van https://hetverkoopbureau.be/. Nederlandstalig en responsive. Broncode voor de eerste operationele versie; het is nog geen volledig aangesloten telefooncentrale.

## Cloudflare Workers

Deze GitHub-versie is zelfstandig deploybaar met Cloudflare Workers en Supabase Auth. Zie [de installatiehandleiding](docs/CLOUDFLARE.md). GitHub Actions controleert TypeScript, tests, productiebuild en Wrangler dry-run.

## Nieuwe werkplekfuncties

Takenbord en takenlijst, persoonlijke en klanttaken, deadlines, prioriteiten en dashboardfocus. Koppelingenpagina voor Gmail OAuth en een ingebouwde OpenAI-assistent met te beoordelen taakvoorstellen. Externe koppelingen worden pas actief na eigen configuratie/toestemming; zie [INTEGRATIONS.md](docs/INTEGRATIONS.md).

## Beschikbaar

- Visuele pipeline met versleepbare prospecten, fases en ingeschatte opportuniteitswaarde.
- Dagplanning met open en achterstallige opvolgingen; marktoverzicht van je eigen database.
- Klantdossiers met gekoppelde campagnes, contacten, opvolgingen en resultaten.
- Datum-, medewerker- en resultaatfilters; exports volgen de zichtbare selectie.
- Klanten en campagnes, afzonderlijke prospectendatabases en klantselectie.
- Prospectfiches met contactgegevens, prioriteit, notities en belhistoriek.
- Excel (.xlsx) / CSV-import met kolomkoppeling en duplicaatdetectie. Bestaande contacten worden overgeslagen en nooit blind overschreven.
- Bellijsten per ISO-week/jaar, aanvullen, volgorde aanpassen en ongebelde contacten naar een volgende week kopiëren.
- Centrale belwerkplek met scripts, meerdere resultaten en verplichte datum bij callback/mailopvolging.
- Handmatige registratie van extern gevoerde gesprekken; opslag van bellog, prospectstatus en opvolgactie in één transactie.
- Belregels: maximum pogingen, wachttijd na afwijzing, blokkering niet-meer-contacteren, vervallen opvolgingen bovenaan.
- Urenregistratie: werksessie starten/pauzeren/stoppen en handmatige registratie/correctie. Niet opgeslagen sessietijd gaat bij herladen verloren.
- Dashboard, bellogs, CSV/Excel-export, bewerkbare weekrapportages, PDF via browserafdruk.
- Interactieve belscripts en voorbereidende medewerkerfiches/toewijzingen.
- Bewerkbare standaardregels en klantspecifieke resultaten/regels.
- Eigen gegevens in Supabase; aparte fictieve voorbeeldmodus in het geheugen, zonder productiegegevens te maken.

## Nog niet actief

Browsertelefonie, inkomende gesprekken/screen-pop, automatische technische oproepevents en kostenmeting vragen nog een SIP-provider en Asterisk/WebRTC-server. De belknop is daarom expliciet uitgeschakeld. De microfoontest is uitsluitend een apparaattest.

Teamfiches zijn geen accounts: medewerkersuitnodigingen, gedeelde rollen en campagneautorisatie voor meerdere bellers zijn nog niet geactiveerd. De huidige applicatie is een persoonlijke werkplek per geverifieerde Supabase Auth-identiteit. Geplande rapportverzending, geautomatiseerde back-ups/hersteltests en externe CRM-integraties staan nog open. Geen opname, automatische dialer of externe mailverzending. De AI-assistent vereist een eigen OpenAI API-key.

## Architectuur en gegevens

React 19 + TypeScript + Vinext op Cloudflare Workers. UI in `app/workspace.tsx`, domeinregels in `app/model.ts`. Serverroutes autoriseren iedere aanvraag op basis van de door de Worker door Supabase Auth geverifieerde identiteit. `app/store.ts` kiest de externe Supabase-backend wanneer `HVB_BACKEND_URL` is ingesteld; de D1-adapter is alleen een lokale ontwikkel-/testfallback.

Supabase-project: `nyeovdpntczfsnykyhrv` (EU). PostgreSQL-tabellen `hvb_records`, `hvb_audit`, `hvb_backend_keys`. RLS staat aan; anon/authenticated hebben geen tabeltoegang. Alleen de server-side Edge Function werkt met de ingebouwde service role. Browsercode ontvangt nooit een service key of backendtoken.

De private applicatieserver gebruikt een afzonderlijk, willekeurig backendtoken. Supabase bewaart uitsluitend de SHA-256-hash. De Edge Function valideert die sleutel voor elke operatie; `hvb_apply_changes` is SECURITY INVOKER, alleen uitvoerbaar voor service_role en verwerkt een batch atomair. E-mail/telefoon/bedrijf+naam worden ook via unieke indexen beschermd. Owner en klant worden aan de serverkant begrensd. Dit is een private beheeromgeving, geen openbare multi-tenant SaaS.

De Supabase advisor meldt informatief RLS zonder client policies: dit is hier bewust, omdat browserrollen helemaal geen toegang behoren te krijgen. Beveiliging niet versoepelen door algemene authenticated-policies toe te voegen.

## Ontwikkelen

Node 24; tests gebruiken node:sqlite.

```sh
npm ci
npm run dev
npm run build
npx tsc --noEmit
node --experimental-strip-types scripts/test-domain.mjs
node scripts/test-api.mjs
```

De repository bevat package-lock.json. Deze repository gebruikt een zelfstandige Wrangler-configuratie; de oorspronkelijke Sites-publicatie wordt hierdoor niet aangepast. De database-migratie staat in `supabase/migrations`; de D1-testmigratie staat in `drizzle`. De lokale ontwikkelpreview toont voorbeeldgegevens; productiedata vereist geverifieerde Supabase Auth-identiteit.

## Runtimeconfiguratie

Alleen server-side:

- `HVB_AUTH_URL`: Supabase-project-URL.
- `HVB_AUTH_KEY`: publishable key (geen geheime service key).
- `HVB_BACKEND_URL`: Supabase Edge Function URL.
- `HVB_BACKEND_TOKEN`: geheime, uitsluitend server-side sleutel. Niet in GitHub of browserbundels zetten.

De Edge Function gebruikt Supabase's ingebouwde `SUPABASE_URL` en `SUPABASE_SERVICE_ROLE_KEY`; die worden niet uit Supabase geëxporteerd.

Schema en configuratie zijn gedocumenteerd in `docs/DEPLOYMENT.md`; telefonievoorbereiding in `docs/TELEPHONY.md`. Controleer eigendom/licentie van merkassets bij overdracht; logo en Geist komen van de bestaande website. De commerciële rechten op de eigen code worden door opdrachtgever/ontwikkelaar contractueel bepaald, niet door deze README.
