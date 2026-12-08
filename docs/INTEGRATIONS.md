# Taken, Gmail en AI

## Taken

Taken zijn records van kind `task`. Ze kunnen persoonlijk zijn (lege clientId) of aan een bestaande klant gekoppeld. Status: Te doen / Bezig / Afgerond; prioriteit: Laag / Normaal / Hoog. Deadline is een datum, geen automatische notificatie. Toewijzing is een planningsveld, geen account of gedeelde autorisatie. Opslag gebruikt dezelfde owner-isolatie, audits en optimistic concurrency als de rest van de CRM.

## OpenAI

Nicolas opent Koppelingen en voert zijn OpenAI API-key in het afgeschermde veld in. De server controleert modeltoegang en bewaart de key versleuteld. Standaardmodel: gpt-5.4-mini, wijzigbaar naar een toegankelijk Responses-model met Structured Outputs. API-tegoed moet aanwezig zijn. Modelverificatie bewijst modeltoegang, maar garandeert geen beschikbaar API-tegoed of succesvolle toekomstige antwoorden.

De assistent gebruikt de Responses API met store:false, maximaal 3.000 outputtokens en maximaal 150 CRM-records per vraag. Er wordt geen chatgeschiedenis opgeslagen. Alleen de geselecteerde klantcontext wordt gebruikt. Gmail-mailheaders worden uitsluitend meegestuurd als de gebruiker die optie expliciet aanvinkt. De assistent kan geen mail versturen. Hij maakt ondertekende actieplannen (10 minuten geldig) voor taken aanmaken, taakstatus wijzigen, prospectprioriteit en bellijsten. De gebruiker beoordeelt het plan en klikt op uitvoeren. Uitvoering controleert de eigenaar, klantselectie, recordversie en geblokkeerde contacten opnieuw. Herhaalde uitvoering wordt geweigerd. Losse taakvoorstellen openen een bewerkbaar formulier.

## Gmail

De Google-app moet één keer worden geregistreerd door de beheerder:

1. Maak een Google Cloud-project of selecteer een bestaand project.
2. Activeer Gmail API. Configureer OAuth consent/branding/audience.
3. Maak een OAuth client van type Web application.
4. Exacte redirect URI: `https://crm-het-verkoopbureau.giannismarleotech.workers.dev/api/integrations/gmail/callback`.
5. Zet `GOOGLE_CLIENT_ID` en `GOOGLE_CLIENT_SECRET` als runtimewaarden bij de Worker; client secret altijd als Secret. Nooit in GitHub zetten.
6. Voeg in testmodus de Google-accountadressen van de gebruikers toe als test users. Google kan voor extern productiegebruik verificatie eisen; testmodus heeft beperkingen, waaronder mogelijk kortlevende refresh tokens.
7. Nicolas kiest in de CRM Koppelingen → Verbinden met Google en verleent zelf toestemming.

Scope is alleen `https://www.googleapis.com/auth/gmail.metadata`. De CRM toont maximaal 10 inboxberichten met onderwerp/afzender/datum. Geen body, bijlagen, verzenden of verwijderen. Er is geen achtergrondmailimport. Ontkoppelen trekt de Google-token in en verwijdert de opgeslagen versleutelde credential. Test met een echte Google OAuth-app voordat je de Gmail-koppeling operationeel noemt.

## Geheimen en runtime

`INTEGRATION_KEY` is een afzonderlijke willekeurige Worker Secret, aangemaakt bij deze uitbreiding. Bewaar deze bij herstel: zomaar vervangen maakt bestaande koppelingen onleesbaar. Credentials staan als A256GCM-versleutelde JWE in `hvb_connections`; subject bindt de ciphertext aan de owner. Tabel heeft RLS en geen anon/authenticated privileges. De backend vereist het bestaande servercredential. De gewone records-API retourneert nooit integratiecredentials.

OAuth-state wordt versleuteld aan de CRM-gebruiker gebonden in een HttpOnly/Secure/SameSite=Lax-cookie van 10 minuten. De callback valideert state en identiteit. Alle muterende integratie-POSTs/DELETEs controleren Origin. De backend stelt owner uitsluitend op basis van de geverifieerde CRM-sessie in.

## Verificatie en beperkingen

Unit/API-tests controleren taakvalidatie en owner-isolatie, credential-encryptie en owner-binding, CSRF, afwezige configuratie, redactie van secrets, contextselectie en AI-voorstellen zonder writes. OAuth en OpenAI-responses zijn daarbij gemockt; echte end-to-endtests vereisen de eigen keys/toestemming. Een ChatGPT/Gmail-plugin in ChatGPT is geen runtimecredential voor deze zelfstandig gehoste app.

## Klantportalen

Klantportalen → Portaal activeren maakt een persoonlijke link die 7 dagen geldig is. De beheerder deelt deze zelf. Bezit van de link geeft toegang; er is geen apart klantwachtwoord. Nieuwe toegang vervangt de vorige link en sessies. Intrekken blokkeert ook bestaande sessies direct bij hun volgende aanvraag. De versleutelde toegang staat in het URL-fragment, wordt na openen uit de URL verwijderd en omgezet naar een Secure/HttpOnly-cookie. De eigenaar en klant worden uitsluitend uit deze toegang bepaald, nooit uit uploadvelden.

Klanten zien hun bedrijfsnaam, totalen voor prospecten/gesprekken/meetings, campagnebenamingen en lijsten. Geen interne notities, individuele contactgegevens of andere klanten. CSV/XLSX wordt in de browser gelezen (eerste werkblad, maximaal 3 MB en 500 contacten). Na controle worden contacten en een bellijst atomair opgeslagen. Duplicaten worden per klant overgeslagen. De originele bestanden worden niet bewaard. Uploads hebben een herhaalbeveiliging; er is geen automatische e-mail. Telefoonvelden in Excel als tekst opslaan voor behoud van voorloopnullen.

Het dashboard bevat snelle acties, een zoekmenu (Cmd/Ctrl+K), een geanimeerd verbindingsbeeld en een knop naar de assistent. Reduced-motion wordt gerespecteerd. Portal- en actieplantests controleren afscherming, intrekken, dubbele imports, herhaalde uitvoering en gewijzigde gegevens.

## Hulp bij verbinden

Het scherm Koppelingen bevat links naar API-keybeheer en facturatie, drie OpenAI-stappen, een verborgen geavanceerde modelkeuze, directe Google/Cloudflare-beheerlinks en een kopieerbare callback-URL. De status kan opnieuw worden opgehaald zonder pagina-herlaad. De OpenAI-test stuurt uitsluitend een vaste testvraag naar Responses (geen CRM- of mailboxgegevens, store:false, maximaal 512 outputtokens). De test verbruikt API-tegoed en controleert een echt antwoord; alleen key-opslag controleert modeltoegang. Gmail Inbox testen controleert de bestaande mailboxverbinding. Geen test wordt automatisch uitgevoerd.
