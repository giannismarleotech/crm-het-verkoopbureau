# Het Verkoopbureau ChatGPT-plugin

Persoonlijke MCP-plugin, gehost op dezelfde Cloudflare Worker als de CRM.

1. Open https://chatgpt.com/plugins en kies **+ → Add custom MCP server**.
2. Naam: **Het Verkoopbureau**.
3. Server URL: `https://crm-het-verkoopbureau.giannismarleotech.workers.dev/mcp`.
4. Authenticatie: **OAuth**, automatische clientregistratie. Als handmatige registratie vereist is: client-ID `hvb-chatgpt`, geen client secret, publieke client met PKCE S256. De toegelaten callback is `https://chatgpt.com/connector_platform_oauth_redirect`.
5. Maak de persoonlijke plugin aan, installeer hem, verbind je CRM-account en controleer het toestemmingsscherm.
6. Selecteer de plugin via @ in ChatGPT Work.

Je ChatGPT-account/werkruimte moet eigen MCP-plugins toestaan. De server publiceren installeert niet automatisch een plugin in ChatGPT. Er is geen publieke winkelvermelding aangemaakt.

## Mogelijkheden

- Klanten, prospecten en taken zoeken (25 resultaten per pagina).
- Maanddoel en omzet raadplegen, in eurocenten exclusief btw.
- Taken, klanten, maanddoelen, bellijsten en prospectprioriteiten als voorstel voorbereiden.
- Wijzigingen alleen bevestigen in de ingelogde CRM via een 10 minuten geldige beoordelingslink.
- Geen Gmail-inhoud, API-keys, wachtwoorden of interne klantnotities via de plugin.

De ingebouwde assistent kan ook klanten en maanddoelen voorbereiden en de huidige maandvoortgang raadplegen. Hiervoor blijft een eigen OpenAI API-key bij Koppelingen nodig.

## Beveiliging

OAuth authorization-code + PKCE S256; redirect- en resourcecontrole; eenmalige codes van 5 minuten; access tokens van 1 uur; roterende refresh tokens met maximaal 90 dagen toegang. Elke toolaanvraag controleert de persoonlijke autorisatie in de database. Intrekken via Koppelingen blokkeert alle bestaande pluginverbindingen voor dit account. Metadata en toollijsten zijn publiek; CRM-gegevens vereisen een geldig token. De callback gebruikt issuer identification.

## Klanten importeren

Klanten → Importeren: CSV (komma/puntkomma/tab) of XLSX, maximaal 1.000 rijen en 5 MB. Kolommen koppelen, eerste 5 rijen bekijken, vervolgens bevestigen. Bedrijfsnaam verplicht. Duplicaten op genormaliseerde naam, e-mail of telefoon worden overgeslagen en bestaande klanten blijven ongewijzigd. Prospectimport blijft beschikbaar per klant. Voorbeeldbestanden staan in het importvenster.

## Uitgebreide CRM-toegang

De extra scope `crm.records` geeft na nieuwe toestemming toegang tot `search_crm` en `prepare_crm_changes`. Bestaande beperkte tokens krijgen deze toegang niet automatisch. Kies opnieuw Verbinden en geef uitgebreide CRM-toegang. Nieuwe tools kunnen een vernieuwing van de pluginconfiguratie in ChatGPT vereisen.

Ondersteund: klanten, prospecten, taken, campagnes, bellijsten, opvolgingen, belscripts, uren, rapporten, doelen, omzet, offertes en facturen opzoeken, aanmaken en bijwerken. Bellogs zijn alleen leesbaar. Per voorstel maximaal acht wijzigingen, expliciete bevestiging in de CRM, tien minuten geldig. Updates controleren versies; duplicaten en geblokkeerde contacten worden gecontroleerd voor voorbereiding én uitvoering. Offertes en facturen worden geregistreerd, niet verzonden.

Niet beschikbaar via deze plugin: verwijderen, toegang verlenen, instellingen of geheime sleutels uitlezen, e-mails versturen, echte telefoongesprekken starten. De Gmail- en telefonie-integratie zijn aparte voorzieningen.

OAuth-herstel: het toestemmingsformulier gebruikt `Referrer-Policy: same-origin` en staat in `form-action` uitsluitend de eigen oorsprong plus de vaste ChatGPT-callback toe. Zo blijft de CSRF-controle actief en kan de browser de 303-doorverwijzing volgen.

## Leadlijsten per werkomgeving

Bellijsten → Leadlijst importeren: kies expliciet een werkomgeving en lijstnaam, laad CSV/XLSX, koppel kolommen en bevestig het voorbeeld. Maximaal 1.000 rijen. Contacten en lijst worden samen in één databasetransactie opgeslagen. Duplicaten worden alleen binnen de gekozen werkomgeving herkend en in de lijst hergebruikt; geblokkeerde contacten worden uitgesloten. Bij Alle klanten is geen werkomgeving vooraf geselecteerd.
