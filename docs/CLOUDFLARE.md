# Deploy op Cloudflare Workers

Deze versie gebruikt een eigen gebruikersnaam/wachtwoord-login via Supabase Auth. Cloudflare Access / Zero Trust is niet nodig.

| Instelling | Waarde |
| --- | --- |
| Repository | giannismarleotech/crm-het-verkoopbureau |
| Branch | main |
| Root directory | `/` |
| Build command | `npm run build` |
| Deploy command | `npm run deploy` |
| Node | 24 |
| Worker | crm-het-verkoopbureau |

## Runtimeconfiguratie

`HVB_AUTH_URL`, `HVB_AUTH_KEY` (publishable) en `HVB_BACKEND_URL` staan in wrangler.jsonc. Alleen `HVB_BACKEND_TOKEN` is een Worker Secret. Deze sleutel is op de productie-Worker ingesteld en de hash staat in Supabase; plaintext hoort nooit in GitHub of browserbundels. De Supabase service-role key blijft uitsluitend in Supabase.

GitHub Actions test, bouwt en valideert. Cloudflare Builds publiceert na een push op main. `keep_vars` bewaart dashboardvariabelen. De gebundelde Worker-config staat in dist/server/wrangler.json.

## Accounts

De login vertaalt een genormaliseerde gebruikersnaam intern naar `<username>@users.hvb.invalid`. Dit is een technische identificatie, geen echte mailbox. Er is geen publieke registratie en geen e-mailherstel voor deze accounts. Nieuwe accounts worden door een beheerder aangemaakt via de Supabase Admin API, met `email_confirm: true` en server-beheerde `app_metadata.hvb_enabled: true`. Gebruikers kunnen die autorisatie niet zelf toevoegen. Het eerste account is aangemaakt; wachtwoorden staan niet in deze repository.

De browser krijgt uitsluitend een Secure, HttpOnly, SameSite=Lax sessiecookie. De Worker controleert iedere beschermde aanvraag opnieuw bij Supabase Auth en overschrijft alle aangeleverde identiteitsheaders. De sessie duurt maximaal een uur; daarna opnieuw aanmelden. Er worden geen refresh tokens opgeslagen. Login- en logout-POSTs vereisen de eigen Origin. Supabase Auth verzorgt wachtwoordhashing en rate limiting. Verwijder `hvb_enabled` om toegang direct te blokkeren bij de volgende aanvraag.

Elke gebruiker heeft een eigen werkruimte onder `supabase:<user-id>`. Medewerkerfiches zijn nog geen gedeelde accounts of rollen. Bestaande ChatGPT-/Access-werkruimtes worden niet automatisch overgezet. De database bevatte bij deze overschakeling geen CRM-records.

## Testen

```sh
npm ci
npm run check
npm test
npm run build
npm run deploy:check
```

`npm run dev` laat de voorbeeldinterface zien; echte API-aanvragen krijgen lokaal geen nagebootste identiteit. De productieversie opent standaard eigen gegevens. Voorbeeldgegevens zijn optioneel en uitsluitend tijdelijk in het geheugen. `npm run deploy:check` publiceert niets.

Test na wijzigingen: anonieme API geeft 401, verkeerd wachtwoord geeft 401, login zet een beveiligde cookie, eigen gegevens kunnen worden opgeslagen en opnieuw geladen, uitloggen verwijdert de cookie. Stop lopende urenregistratie voor uitloggen.

SIP-telefonie vereist nog een provider; de browserbelknop blijft uitgeschakeld tot de integratie echt beschikbaar is. Wachtwoordherstel verloopt voorlopig via de beheerder.
