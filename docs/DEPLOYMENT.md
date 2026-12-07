# Installatie, beheer en overdracht

## Zelfstandige Workers-hosting

Volg [CLOUDFLARE.md](CLOUDFLARE.md). Deze GitHub-versie verifieert Cloudflare Access JWTs en overschrijft identiteitsheaders. De oorspronkelijke private Sites-publicatie staat hier los van.

## Supabase

Project: nyeovdpntczfsnykyhrv. De init-migratie is al toegepast en de `hvb-backend` Edge Function is gedeployed. Wijzig reeds toegepaste migraties niet; maak vervolg-migraties.

De Edge Function heeft gateway `verify_jwt=false` omdat hij zelf een app-specifiek servercredential controleert. Dat is geen anonieme database-API: zonder geldig backendtoken retourneert hij 401, en alle tabelrechten voor anon/authenticated zijn ingetrokken. De publishable key is niet voldoende voor toegang tot CRM-data.

Bij overdracht: maak een nieuwe cryptografisch willekeurige sleutel, schrijf de SHA-256-hash naar hvb_backend_keys, zet de volledige sleutel als runtimegeheim op de appserver, publiceer en test, en deactiveer daarna de vorige sleutel. Sla nooit het plaintext token of de service role key in Git op.

Een klant verwijderen wordt geblokkeerd zolang gekoppelde gegevens bestaan. Individuele verwijderingen verwijderen niet automatisch de gehele historische relatie; voor een AVG-verwijderverzoek moeten ook bijbehorende gesprekken, notities, opvolgingen, rapportteksten en bewaartermijnen worden beoordeeld. CSV-export is geen volledige disaster-recovery-back-up.

## Lokale controle

`npm ci`, `npm run check`, `npm test`, `npm run build`, `npm run deploy:check`. `npm run dev` biedt alleen de voorbeeldmodus; er worden geen echte identiteiten gesimuleerd. De API-tests gebruiken een wegwerp SQLite database en gemockte identiteit.

## Productiegates voor klantgebruik

1. SIP/Asterisk-aansluiting en echte end-to-end beltest.
2. Onafhankelijke gebruikersaccounts, MFA/rollen en klantlidmaatschappen wanneer meerdere bellers toegang krijgen.
3. Verwerkersafspraken, bewaartermijnen, toegang/auditcontrole en een hersteltest van databaseback-ups.
4. Paginated API/UI voor grote TAM-datasets: deze eerste versie laadt de werkruimte in één keer; de backend staat maximaal 50.000 records toe.
5. Persistentie/herstel van nog lopende werksessies bij browsercrash; nu wordt pas bij stoppen een urenrecord vastgelegd.
6. Monitoring, foutmeldingen, weekrapportplanning en productieacceptatie met een echte campagne.

## Validatie

TypeScript en productiebuild; domeintests voor ISO-jaargrenzen en belregels; API-tests voor 401, ownerafscherming, duplicaten, conflicten en atomaire call+followup. Live Supabase-test controleert serverauthentication, schrijven/lezen, conflictrollback, ownerafscherming en ruimt de eigen testdata op. Visuele desktopcontrole van dashboard en formulier; mobiele indeling via responsive CSS, aparte apparaatacceptatie blijft aanbevolen.
