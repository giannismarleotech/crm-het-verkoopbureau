# Telefonie — voorbereid, nog niet aangesloten

De gebruiker heeft bevestigd dat er nog geen SIP-provider of centrale is. Er wordt geen provideraccount aangemaakt, geen nummer besteld en geen betaald abonnement geactiveerd. De huidige UI bevat uitsluitend handmatige registratie en een optionele microfoontest.

## Gewenste koppeling

Browser WebRTC/SIP over WSS → Asterisk met PJSIP → zakelijke SIP-trunk → publiek telefoonnetwerk. Asterisk draait op een eigen server; Cloudflare Workers zijn niet geschikt om zelf RTP/UDP of een Asterisk-daemon te hosten. Een TURN/STUN-oplossing en geldig TLS-certificaat zijn nodig voor uiteenlopende netwerken/headsets.

SIP-provider, nummers en server op naam van Het Verkoopbureau. Selecteer een provider die Belgische en Nederlandse nummers, nummerportering, toegewezen caller-ID en CDR-export ondersteunt. Tarieven moeten bij keuze schriftelijk worden geverifieerd; er worden geen verzonnen maandprijzen of minuutkosten in de app getoond.

## Integratiecontract voor volgende fase

- Geen auto-/powerdialer. Alleen een expliciete gebruikersklik start een oproep.
- Korte server-geautoriseerde browsersessie per medewerker en toegewezen klant/campagne.
- Uitgaande nummers server-side beperken tot de caller-ID's van die klant; gebruikersinvoer mag de providerconfig niet overschrijven.
- Centrale zendt geauthenticeerde gebeurtenissen (initiated, ringing, answered, ended, failed, missed) naar een webhook, met stabiele provider call-ID en idempotency key.
- Bellog automatisch bij aanvang maken; antwoord-/eindtijden en effectieve gesprekstijd uitsluitend uit vertrouwde centrale-events.
- Commerciële resultaten gescheiden houden van technische status. UI kan geen geslaagde netwerkoproep simuleren.
- Incoming call: nummer normaliseren, juiste klant bepalen, prospectfiche tonen; missers als gemiste oproep bewaren.
- Dubbele en vertraagde events testen; een ontbrekende callback mag geen dubbele belpoging of dubbele facturatie veroorzaken.
- Audit, webhook rate limiting, replaybescherming, credentialrotatie en least-privilege centraleaccount.
- DNC, poginglimiet en toegangsrechten controleren vóór het aanbieden van een belsessie.

## Eerste acceptatiemilestone

Eén echt BE/NL-nummer handmatig bellen vanuit de eigen applicatie, tweerichtingsaudio via headset, ophangen, precies één bellog met juiste nummers, tijden en technische status. Daarna testen met inkomend, bezet, niet opgenomen, netwerkverlies, verkeerd nummer, browserherladen en een geblokkeerde prospect. Pas na die tests live klantcampagne starten.

Opnames/transcripties zijn niet gebouwd. Die vragen een afzonderlijke technische en juridische beoordeling, toestemmings-/meldingsflow, bewaartermijn en toegangsbeheer.
