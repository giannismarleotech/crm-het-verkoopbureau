# RSafe-pilot — bellen en campagnebeheer

De pilot gebruikt de bestaande klant **RSAFE B.V.**. Andere klanten worden niet gemigreerd. Er zijn geen testcontacten in de productiegegevens geplaatst.

## Dagelijkse workflow

1. Kies **Eigen gegevens → RSAFE B.V. → Belcampagnes**.
2. Open **CSV importeren**, kies week en lijstnaam en koppel de kolommen. Bedrijfsnaam is verplicht; andere velden mogen leeg zijn. Gebruik internationale nummers als tekst, bijvoorbeeld `+3225551234`.
3. Controleer de batchpreview en de geweigerde rijen. Eén goedkeuring voert de volledige geldige batch atomair uit. Een conflict maakt geen gedeeltelijke wijzigingen.
4. Open **Belwerkplek**, kies de lijst en start je sessie. De oorspronkelijke rijvolgorde blijft behouden; verschuldigde callbacks krijgen voorrang.
5. Klik **Bellen**, voer het gesprek en kies een resultaat. Voeg eventueel notities en een expliciete opvolgdatum toe. **Opslaan & volgende** bewaart resultaat en opvolging samen.
6. Pauzeer of hervat de sessie. De actieve tijd wordt iedere twintig seconden opgeslagen, met maximaal dertig seconden per heartbeat; pauzes tellen niet mee. De laatst gekozen contactpersoon en afgewerkte contacten blijven bewaard.
7. **Opvolgingsagenda** bevat permanente opvolgingen; kies Alle klanten voor het centrale overzicht. **Weekrapport** toont resultaten en uren. Via **Rest naar volgende week** maak je een nieuwe selectie van niet-afgewerkte contacten.

## CSV en identiteit

Tot 10.000 rijen en 12 MB per bestand; automatisch getest met 5.000 contacten. Alle velden uit de ontwikkelspecificatie staan in de kolommapping, plus bedrijfsomschrijving, belreden en bezwaren.

Een expliciet contact-ID is de sterkste identiteit. Zonder ID worden bedrijf + e-mailadres of bedrijf + contactnaam gebruikt. Een telefoonnummer alleen voegt personen niet samen. Gebruik stabiele bedrijfs- en contact-ID's bij wekelijkse imports. Ambigue identiteiten worden geweigerd. Gewijzigde namen zonder stabiel ID kunnen niet betrouwbaar automatisch herkend worden.

Lege velden wissen niets. Bestaande opvolgdata, blokkades en historiek blijven behouden. Een identieke import met dezelfde klant, lijstnaam en week hergebruikt de lijst. Prospecten blijven permanent bestaan, onafhankelijk van een weeklijst. Geïmporteerde opvolgdata zijn interne opvolgingen, geen bevestigde meetings.

## Telefonie aansluiten

Er is nog **geen telefonieaccount**. Daarom is live bellen nog niet geaccepteerd.

1. Maak voor Het Verkoopbureau een Twilio-account en activeer facturatie.
2. Voorzie een gekocht of geverifieerd uitgaand nummer dat gebruikt mag worden; controleer de landrechten.
3. Maak een TwiML-app met Voice URL `https://crm-het-verkoopbureau.giannismarleotech.workers.dev/api/voice/twiml`, methode POST.
4. Maak een API-key in hetzelfde account.
5. Vul Account SID, Auth Token, API Key SID/Secret, TwiML App SID en uitgaand nummer in onder **Koppelingen → Bellen vanaf je pc**. Deel sleutels niet in chat of GitHub.
6. Test met een afgesproken testnummer, een headset en microfoontoestemming. Controleer niet opgenomen, beantwoord, duur en ophangen voordat echte prospecten worden gebeld.

De browser krijgt uitsluitend een kort geldig belticket en beperkt Voice-token. Providergeheimen blijven versleuteld op de server. Alleen ondertekende Twilio-events leveren technische belregistraties op. Een voorbereide oproep of klik telt niet als poging. Geen Apple Developer-account of eigen Asterisk-server nodig. Providerkosten vallen buiten CRM-hosting.

## Resultaten en opvolging

Technische status en commercieel resultaat zijn gescheiden. Resultaten kunnen pas na een afgeronde providerpoging worden opgeslagen. Niet opgenomen gebruikt maximaal drie pogingen, andere dagen en verschoven tijdstippen. Geen interesse: standaard 75 dagen; momenteel geen behoefte: 35 dagen; informatie: 2 dagen. Beheerders wijzigen dit per klant onder Belregels. Een toekomstige expliciete callback gaat voor de standaardcadans; een contactstop gaat voor alles.

Persoonsblokkades en bedrijfsblokkades sluiten bestaande én nieuw geïmporteerde contacten uit. Een verkeerde nummerregistratie verplaatst het contact naar Research. Een open meeting wordt niet opnieuw koud gebeld. Een meeting vereist een datum én bevestiging dat die met de prospect is afgesproken.

## ChatGPT/MCP

Na opnieuw verbinden/vernieuwen van de toolcatalogus zijn drie aanvullende tools beschikbaar:

- `prepare_campaign_batch`: import via CSV-tekst + mapping of maximaal 10.000 objecten; bulkupdates; lijsten; belresultaten op bestaande provideroproepen. Geeft een reviewlink, voert zelf niets uit.
- `get_campaign_queue`: actuele queue met paginering, klant en lijst verplicht.
- `export_client_data`: gepagineerde export; volg `nextOffset` tot null.

`search_crm` leest de historie, scripts, uren en rapporten. Bulkverwerking heeft één goedkeuring in de CRM, dertig minuten geldigheid, versiecontrole en auditlogging. Herhaald uitvoeren van hetzelfde batch-ID is een no-op. Bij een conflict of verlopen preview moet een nieuw voorstel worden gemaakt. MCP plaatst zelf geen telefoongesprekken en krijgt geen providergeheimen.

## Team

Bestaande geactiveerde CRM-accounts kunnen onder **Team** klanttoegang krijgen. De beheerder kan bellijsten toewijzen. Een atomair databankslot verhindert gelijktijdige oproepen naar dezelfde prospect. Slots verlopen bij niet gestarte oproepen na vijf minuten; provideroproepen verlengen de reservering en terminale provider-events geven haar vrij. Persoonlijke OAuth-toestemmingen blijven aan de eigen gebruiker gekoppeld.

## Acceptatie en resterende live controles

| Test | Softwarecontrole | Praktijkpilot |
|---|---|---|
| 1. CSV import | 5.000 records getest | Echte RSafe CSV nog controleren |
| 2. Herimport | Geen dubbele contacten; stabiele identiteit | Echte CSV herhalen |
| 3. Volgorde | Bronvolgorde en callbacks getest | In werkplek controleren |
| 4. Click-to-call | SDK, tickets en ondertekende webhooks getest met simulatie | Telefonieaccount en echte test nodig |
| 5. Resultaat | Providerpoging vereist; atomair | Na testgesprek controleren |
| 6. Callback | Expliciet versus intern en prioriteit getest | Datum kiezen en hervatten |
| 7. Pauze/hervat | Sessie en positie worden opgeslagen | Browser sluiten/heropenen controleren |
| 8. Nieuwe week | Nieuwe selectie, permanente historie | Pilotlijst meenemen |
| 9. Rapport/uren | Berekeningen en sessieopslag geïmplementeerd | Vergelijken met testgesprek |
| 10. ChatGPT-lijst | Bulktool + reviewflow geïmplementeerd; OAuth-regressietests | In Nicolas' ChatGPT opnieuw verbinden en testen |

`npm run check`, `npm test`, `npm run build` en `npm run deploy:check` zijn de lokale gates. `scripts/test-campaign-db.sql` controleert rechten, tenantisolatie, OAuth-eigendom, gelijktijdige claims, batchreplay, versieconflicten en intrekking met volledig teruggedraaide fixtures.

Beperkingen: Gmail heeft momenteel metadatarechten; verzonden opvolgmails worden nog niet automatisch aan campagnes gekoppeld. Informatie-acties worden daarom afzonderlijk geteld en nooit als werkelijk verzonden mails voorgesteld. Browser-/provideruitval kan een open oproep zonder laatste callback laten staan tot de reservering verloopt; de live pilot moet providerdelivery en herstel controleren. De complete acceptatietest is nog niet geslaagd en overige klanten worden pas daarna gemigreerd.
