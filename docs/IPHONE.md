# HVB Bellen voor iPhone

## Status

De repository bevat de native SwiftUI-app, de CRM-belopdrachten en de synchronisatie-API. Dit is nog geen geïnstalleerde of op een echte iPhone gevalideerde telefonieoplossing. De app moet ondertekend, op een geschikt EU-toestel geïnstalleerd en end-to-end getest worden voordat Nicolas ermee gaat werken. Een unsigned GitHub-build is geen installeerbare IPA en geen TestFlight-release.

## Voor Nicolas

1. Controleer **Instellingen → Algemeen → Info → iOS-versie**: minimaal iOS 26.
2. Laat de beheerder HVB Bellen installeren via een ondertekende build/TestFlight.
3. Stel HVB Bellen in onder **Instellingen → Apps → Standaardapps → Bellen**. Apple beperkt de benodigde standaardbelapp-functionaliteit tot de EU; het Developer-account moet daar geregistreerd zijn.
4. Open HVB Bellen en meld je aan met hetzelfde CRM-account als op de computer. Geen API-key of extra telefonieaccount nodig.
5. Ga in de CRM naar **Bellen**, kies de juiste werkomgeving/prospect en druk **Klaarzetten op iPhone**. Het nummer moet internationaal zijn (+32, +31, …). Dit is nog geen belpoging en vervalt na 15 minuten.
6. Open **Oproepen** in de iPhone-app en bevestig het nummer met **Bellen via mijn abonnement**. Er wordt nooit automatisch een volgende prospect gebeld.
7. Keer na het gesprek terug naar de app. Oproepstatus, datum en duur worden gekoppeld aan die belopdracht. Vul het zakelijke resultaat, notities en eventuele opvolging in de CRM in; dit werkt het bestaande bellog bij.

Er is geen extra Twilio-nummer of Twilio-minuutprijs. De gebruikelijke kosten/beperkingen van het mobiele abonnement blijven gelden. Apple Developer/distributie en onderhoud zijn aparte kosten; er is nog niets aangekocht.

## Voor de beheerder: bouwen en installeren

Benodigd: Mac, Xcode 26 of nieuwer met iOS 26 SDK, XcodeGen, geschikt EU Apple Developer-team, geschikte fysieke iPhone. Controleer vooraf of het team de Default Dialer App capability kan gebruiken. Kosten en Apple-toestemmingen worden niet automatisch aangegaan.

```sh
brew install xcodegen
cd ios/HVBPhone
xcodegen generate
open HVBPhone.xcodeproj
```

In Xcode: selecteer het HVBPhone-target → Signing & Capabilities → selecteer het juiste EU Development Team. Controleer de bundle identifier `be.hetverkoopbureau.phone` en de **Default Dialer App** capability (`com.apple.developer.dialing-app`). Laat Xcode een passend provisioning profile maken. Gebruik een fysieke iPhone voor de eerste test (een simulator heeft geen echt mobiel abonnement).

Voor TestFlight: stel app-iconen, de vereiste privacyverklaringen en App Store Connect-appmetadata in, archiveer een Release-build en upload via Xcode Organizer. Nodig Nicolas uit als tester. Publicatie/signing vereist toegang tot het gekozen Apple-team en is niet automatisch uitgevoerd door de CRM-deploy. Zet nooit een Apple-wachtwoord, p12 of provisioning secret in git.

GitHub Actions **iPhone app build** genereert het project en compileert met `CODE_SIGNING_ALLOWED=NO`. De gewone Workers-workflow blijft de webapp, API en tests controleren. De app gebruikt uitsluitend de vaste HTTPS CRM-host; externe links openen buiten de ingelogde webview.

## Werking en grenzen

- WebKit bewaart de bestaande HttpOnly CRM-sessie. Geen Supabase service key, hardcoded login of kopie van wachtwoorden in de app.
- Alle telefoon-API-acties vallen onder dezelfde CRM-owner als de ingelogde sessie. Een belopdracht bewaart een vaste prospect/werkomgeving en wordt voor starten opnieuw getoetst aan belregels.
- Een device-ID bindt een gestarte opdracht aan het toestel; dit is géén vervanging voor sessie-authenticatie.
- De app leest lokaal recente oproepen. Alleen één uitgaande oproep met exact het internationale nummer en starttijd binnen het opdrachtvenster wordt doorgestuurd. Bij meerdere mogelijke matches wordt niets geraden. Overige privéoproepen blijven op het toestel.
- Synchronisatie gebeurt bij terugkeer naar de app en elke 15 seconden terwijl die actief is. iOS garandeert geen continue achtergrondverwerking. Er zijn geen pushmeldingen/remote auto-dial, gespreksopnames of transcripties toegevoegd.
- `connected` betekent technisch verbonden; voicemail kan ook opnemen. Er wordt geen commercieel resultaat verzonnen.
- Een gestarte opdracht blijft maximaal 24 uur beschikbaar voor synchronisatie. Bij een mislukte oproep kun je in de CRM de opdracht afsluiten; dit hangt geen lopend telefoongesprek op.
- Bij ontbrekende standaardbelapp-rechten blijft de oproep ongeregistreerd. Een klik of verstreken wachttijd wordt niet als echt gesprek opgeslagen.

## Acceptatietest vóór ingebruikname

1. Log in op de echte iPhone, stel HVB Bellen als standaard in en controleer dat CRM en native wachtrij hetzelfde account tonen.
2. Zet een afgesproken testcontact in een testwerkomgeving klaar. Bevestig zelf de oproep, laat de ontvanger opnemen en hang op. Controleer datum, duur, juiste klant en één bellog.
3. Vul een terugbelresultaat in: één bellog blijft behouden en één opvolging verschijnt.
4. Herhaal voor niet-opnemen/annuleren. Controleer dat technische status niet als een geboekte meeting verschijnt.
5. Doe een privéoproep buiten de app: die mag niet naar de CRM gaan.
6. Test offline na de oproep, heropen met internet, herhaal sync en controleer dat er geen dubbel bellog ontstaat.
7. Test een ander account, geblokkeerde prospect, gewijzigd nummer, verlopen opdracht, dubbele tik en ontbreken van standaardbelapp-rechten.

Apple-referenties:
- https://developer.apple.com/documentation/livecommunicationkit/preparing-your-app-to-be-the-default-dialer-app
- https://developer.apple.com/documentation/livecommunicationkit/conversationhistorymanager
- https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.dialing-app
