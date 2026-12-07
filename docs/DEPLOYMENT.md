# Installatie, beheer en overdracht

## Huidige privéhosting

De Sites-manifest `.openai/hosting.json` bevat alleen projectidentiteit en ontwikkel-D1-binding. De native hosting stelt de beveiligde omgevingsvariabelen in. Publiceren vereist een productiebuild en het normale Sites save/deploy-proces. De source repository bevat geen runtimegeheimen of database-inhoud.

De server vertrouwt de `oai-authenticated-user-id` / `oai-authenticated-user-email` headers uitsluitend achter de private Sites-authenticatieproxy. Zet de Worker **niet rechtstreeks openbaar** zonder een eigen authenticatie- en lidmaatschapslaag die zelf identiteit vaststelt en deze headers verwijdert/overschrijft. Zelfstandige hosting is dus een vervolgstap, geen simpele DNS-wijziging.

## Supabase

Project: nyeovdpntczfsnykyhrv. De init-migratie is al toegepast en de `hvb-backend` Edge Function is gedeployed. Wijzig reeds toegepaste migraties niet; maak vervolg-migraties.

De Edge Function heeft gateway `verify_jwt=false` omdat hij zelf een app-specifiek servercredential controleert. Dat is geen anonieme database-API: zonder geldig backendtoken retourneert hij 401, en alle tabelrechten voor anon/authenticated zijn ingetrokken. De publishable key is niet voldoende voor toegang tot CRM-data.

Bij overdracht: maak een nieuwe cryptografisch willekeurige sleutel, schrijf de SHA-256-hash naar hvb_backend_keys, zet de volledige sleutel als runtimegeheim op de appserver, publiceer en test, en deactiveer daarna de vorige sleutel. Sla nooit het plaintext token of de service role key in Git op.

Een klant verwijderen wordt geblokkeerd zolang gekoppelde gegevens bestaan. Individuele verwijderingen verwijderen niet automatisch de gehele historische relatie; voor een AVG-verwijderverzoek moeten ook bijbehorende gesprekken, notities, opvolgingen, rapportteksten en bewaartermijnen worden beoordeeld. CSV-export is geen volledige disaster-recovery-back-up.

## Lokale D1-fallback

Zonder HVB_BACKEND_URL gebruikt de ontwikkelversie D1. Bouw de app, voer de lokale migratie uit en start de preview:

```sh
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_spicy_pyro.sql
npm run dev
```

Gebruik voor lokale API-tests uitsluitend gesimuleerde identiteiten. De echte productie-identiteit wordt nooit in een browserformulier ingevuld. `scripts/test-api.mjs` gebruikt een wegwerp SQLite database en gemockte identiteit.

## Productiegates voor klantgebruik

1. SIP/Asterisk-aansluiting en echte end-to-end beltest.
2. Onafhankelijke gebruikersaccounts, MFA/rollen en klantlidmaatschappen wanneer meerdere bellers toegang krijgen.
3. Verwerkersafspraken, bewaartermijnen, toegang/auditcontrole en een hersteltest van databaseback-ups.
4. Paginated API/UI voor grote TAM-datasets: deze eerste versie laadt de werkruimte in één keer; de backend staat maximaal 50.000 records toe.
5. Persistentie/herstel van nog lopende werksessies bij browsercrash; nu wordt pas bij stoppen een urenrecord vastgelegd.
6. Monitoring, foutmeldingen, weekrapportplanning en productieacceptatie met een echte campagne.

## Validatie

TypeScript en productiebuild; domeintests voor ISO-jaargrenzen en belregels; API-tests voor 401, ownerafscherming, duplicaten, conflicten en atomaire call+followup. Live Supabase-test controleert serverauthentication, schrijven/lezen, conflictrollback, ownerafscherming en ruimt de eigen testdata op. Visuele desktopcontrole van dashboard en formulier; mobiele indeling via responsive CSS, aparte apparaatacceptatie blijft aanbevolen.
