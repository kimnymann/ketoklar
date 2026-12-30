# KetoKlar Newsletter — beslutningsoplæg, 18. december 2026

**Status: isoleret prototype til gennemgang. IKKE klar til produktion.** Intet i denne mappe er koblet til hjemmesidens ruter, Cloudflare-ressourcer, live-data, rigtige modtagere eller en mailleverandør.

## Hvad er gemt og afprøvet?
- core.mjs: lokal in-memory referencemodel for tilmelding, eksplicit versionsstyret samtykke, double opt-in, hash af tilfældige 256-bit tokens, præferencer, afmelding, suppression, filtrering af publiceret indhold, godkendt udgave, HTML/tekst og mock-mail med afstemning ved ukendt afsendelsesresultat.
- core.test.mjs: 10 Node-tests bestået på Node 22.16.0.
- schema.draft.sql: revideret SQLite-schema med generation, samtykkesnapshot, tokenformål, uændrerlige godkendte udgaver, unikke leveringer og webhook-deduplikering.
- schema.test.py: 8 lokale SQLite-tests bestået.
- preview.html og preview.test.py: lokal, selvstændig dansk designprøve. Chromium-test bestået ved 1280x900 og 390x844. Ingen eksterne HTTP(S)-kald eller JS-fejl observeret. File-URL-navigation var blokeret i testmiljøet; samme HTML blev indlæst med Playwright set_content.
- Alle seks testede filer er læst tilbage fra GitHub, og blob-SHA er sammenholdt med den lokale testversion.

Reproduktion fra repo-roden:
    node --test newsletter/core.test.mjs
    python newsletter/schema.test.py -v
    python newsletter/preview.test.py  # kræver Playwright og Chromium på /usr/bin/chromium

Der er ikke kørt et fuldt Astro-build, en D1/Workers-integrationstest, concurrency/load-test, rigtige e-mailklienttests eller en live maillevering. Mockens in-memory lager og synkrone adapter er kun en referencemodel, ikke en skalerbar produktionsimplementering.

## Integration og sikkerhed
Kildegennemgang: Astro med Cloudflare-adapter, D1-binding DB og Wrangler. Eksisterende opskriftskort linker til /opskrifter/{slug}, artikler og anekdoter til /artikler/{slug}. Indhold skal være godkendt og publiceret i den relevante periode. Opskrifterne har ikke et excerpt-felt i det eksisterende typeschema. Vælg et kort neutralt uddrag eller titel, ikke hele opskriften. Ingen produktionsdata er læst.
Den eksisterende privatlivspolitik omtaler ikke abonnentdata og den kommende mailleverandør. Tilføj særskilt afsnit før indsamling.

Forslag til næste implementering: dedikeret Worker med D1 EU-jurisdiktion valgt ved oprettelse (ikke blot location hint), separate test- og produktionsressourcer, godkendt read-only indholdsgrænseflade. Købeskeder skal indeholde interne ID'er frem for e-mails. EU-jurisdiktion for D1 alene garanterer ikke EU-behandling af Worker-requests, køer eller logs.
Brug samme origin, Turnstile Siteverify på server, applikationsniveau rate limits og atomiske D1-operationer. GET til bekræftelse og menneskelig afmelding må ikke mutere tilstand; POST udfører handlingen. RFC 8058 one-click POST må fungere uden login eller CSRF-cookie; brug formålsafgrænset token. Referrer-Policy no-referrer, Cache-Control no-store, ingen tokens eller adresser i logs. Mailproviderens afmelding og suppression skal synkroniseres med D1. Indbyg manuel kill switch og godkendelse pr. udgave. En allerede accepteret mail kan ikke trækkes tilbage.
Queues kan levere samme job mere end én gang. Atomisk claim, outbox, generation og kontrol af samtykke før afsendelse samt afstemning af tvetydige provider-svar skal implementeres og testes. Unik SQL-nøgle er ikke i sig selv en garanti mod dobbeltafsendelse.
Fastlæg slettepolitik, backup, token-oprydning, minimal suppression efter sletning (med særskilt godkendt nøglebaseret digest), og bevis for samtykke efter tilbagekaldelse. Ingen tracking pixels eller individuel klikprofilering i MVP. Fremtidige reklamer i nyhedsbrevet kræver afgrænset samtykke og tydelig markering; webannoncer er en separat beslutning.

Kilder: https://developers.cloudflare.com/d1/configuration/data-location/ ; https://developers.cloudflare.com/queues/reference/delivery-guarantees/ ; https://developers.cloudflare.com/turnstile/get-started/server-side-validation/ ; https://support.google.com/mail/answer/81126 ; https://forbrugerombudsmanden.dk/alle-emner/uanmodede-henvendelser/uanmodede-elektroniske-henvendelser-spam/

## Leverandør og pris
Officielle oplysninger kontrolleret 18. december 2026. Måned med 5 ugentlige udgaver; servicemails, bekræftelser, moms og øvrig infrastruktur ikke medregnet. Årligt abonnement fravælges i opstarten.

| Abonnenter | Mails i 5-udgavers måned | Mailjet EUR/md, månedlig betaling | Brevo kapacitet, konkret pris uverificeret | AWS SES USD, Essentials / à la carte |
|---:|---:|---:|---|---:|
| 1.000 | 5.000 | Starter 8k: 8 | Starter 10k (kontaktloft 1.500) | 0,80 / 0,50 |
| 5.000 | 25.000 | Essential 50k: 37 | Starter 30k | 4 / 2,50 |
| 10.000 | 50.000 | Essential 50k: 37 (ingen reserve) | Starter 50k | 8 / 5 |
| 50.000 | 250.000 | Premium 250k: 244 (ingen reserve) | Standard >=250k | 40 / 25 |
| 100.000 | 500.000 | Premium 500k: 456 (ingen reserve) | Standard 500k (ingen reserve) | 80 / 50 |

Mailjet: gratis 6.000/md men 200/dag og max 1.000 kontakter; Starter 8.000/md og max 2.000 kontakter; Essential ubegrænset kontakter. September 2026-priser: Essential 15k EUR18/md og Premium 100k EUR101/md. Overforbrug: se officiel overage-tabel; kræver godkendt budget. Brevo: gratis 300/dag; Starter fra USD9/md men 5k-niveau kun 500 kontakter; Standard fra USD18/md. Konkrete priser på større trin kunne ikke verificeres i den dynamiske offentlige prisberegner. Vælg ikke en pris ud fra fra-prisen. AWS SES Essentials USD0,16/1.000, à la carte USD0,10/1.000, begge uden fast gebyr på de angivne niveauer. AWS har nye planer siden juli 2026; nye konto/region-kombinationer starter på Essentials. Kontroller valg af à la carte, produktionsadgang, regionskvoter, eventuelle tilvalg og dataoverførsler.

- Mailjet: data oplyst lagret i Tyskland og Belgien; DPA i vilkår. Marketingkampagner, Send API v3.1 med sandbox og per-message resultater, bounce/spam/unsub-webhooks. Test faktisk tilladt marketingflow, egen afmelding, tracking deaktiveret, autentificering og afstemning.
- Brevo: databasehosting oplyst i Frankrig, Tyskland og Belgien; DPA i vilkår. Marketing Campaign API og webhooks for bounce, spam og afmelding. Test synkronisering af kontakt-/segmentstatus og tracking-indstillinger.
- AWS SES: vælg Frankfurt som foreslået region, DPA i vilkår med SCC; ikke garanti for al behandling i EU. Marketingmail via SESv2, afmeldingsmuligheder og regionale kvoter; kræver større teknisk opsætning, afstemning og godkendt produktionsadgang.
- Alle tre: før valg kontrollér aktuelle underdatabehandlere, faktiske overførsler, retention, sletning, hændelseslog, autentificering, idempotency/reconciliation og om leverandørens marketingendepunkt tillader den ønskede personalisering. DPA er lokaliseret, ikke juridisk godkendt.

Officielle kilder:
- https://www.mailjet.com/pricing/?currency=eur
- https://documentation.mailjet.com/hc/en-us/articles/25750983876763-Mailjet-Subscription-Pricing-Update-September-9-2026
- https://documentation.mailjet.com/hc/en-us/articles/13710460449563-How-can-I-prevent-Extra-Charges-overages
- https://www.mailjet.com/legal/security-privacy/
- https://documentation.mailjet.com/hc/en-us/articles/360042750094-Do-you-provide-a-Data-Processing-Agreement-for-your-clients
- https://dev.mailjet.com/docs/email-api/getting-started/prerequisites
- https://dev.mailjet.com/docs/email-api/webhooks/webhooks-overview
- https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans
- https://help.brevo.com/hc/en-us/articles/360001005510-Data-storage-location
- https://help.brevo.com/hc/en-us/articles/15403782599570-Where-can-I-find-the-Data-Processing-Agreement-DPA
- https://developers.brevo.com/reference/create-email-campaign
- https://developers.brevo.com/docs/marketing-webhooks
- https://aws.amazon.com/ses/pricing/
- https://docs.aws.amazon.com/general/latest/gr/ses.html
- https://docs.aws.amazon.com/ses/latest/dg/sending-email-subscription-management.html
- https://docs.aws.amazon.com/ses/latest/dg/quotas.html
- https://aws.amazon.com/compliance/gdpr-center/

## Beslutninger (ikke godkendt)
1. Start med gratis ugentlig reklamefri udgave; mulighed for senere at vælge anden frekvens; forslag søndag kl. 09 dansk tid; én mail med de valgte emner, ingen mail ved tomt match.
2. Godkend den danske samtykketekst med faktisk juridisk afsender og privatlivslink; bekræftelsestoken 24 timer og engangstoken for præferencer 15 min i prototypen. Reklamer og tilbud i nyhedsbrevet er ikke dækket af denne tekst.
3. Godkend afsender, reply-to, maildomæne og senderautentifikation (SPF/DKIM/DMARC); ingen hemmeligheder i GitHub.
4. Mailjet som enkel pilot, Starter EUR8/md (forudsat branding og API-flow passer), ellers Essential 15k EUR18/md. AWS SES som lavprisalternativ ved skalering. Indhent Brevo-pris før endelig leverandørbeslutning.
5. Godkend designprøven og placering: dedikeret /nyhedsbrev, diskret boks under indhold og link i footer, ingen pop-up til start.
6. Godkend særskilt staging, EU-jurisdiktion, testmodtagere og budget. Før produktion: privacy-review, realistisk concurrency/load-test, webhook-signatur, sikkerhedstest, afmelding i praksis, e-mailklienter, DNS og rollback. Intet merge/deploy uden eksplicit godkendelse.

Ingen konti, DNS, produktionsdatabase, betalingsaftaler eller faktiske mails er ændret af dette arbejde. GitHub-repo er offentligt; kun generiske tekniske udkast og offentlige kilder er gemt.

## Supplerende aftalecheck (18. december 2026)
Mailjets officielle DPA-link fører til Sinchs Data Processing Agreement v8 (29. oktober 2025). Afsnit 3(a)(iv) angiver en undtagelse, hvor Sinch handler som selvstændig dataansvarlig i forbindelse med levering af kommunikation, netværkssikkerhed og spamforebyggelse. Afsnit 12 omtaler internationale overførsler; afsnit 11 beskriver sletning inden for 90 dage efter kontolukning med forbehold. Underdatabehandlerlisten indeholder desuden USA-baserede supportfunktioner for Mailjet. EU-hosting er derfor ikke det samme som udelukkende EU-behandling. Indhent afklaring om Mailjet-specifik anvendelse, behandlingsroller, overførsler og retention før køb/overførsel. Brevos DPA er lokaliseret via officielle hjælpeartikler, men selve vilkårssiden returnerede ikke læsbar aftaletekst i opslaget. Derfor er den detaljerede Brevo-aftalegennemgang åben. AWS DPA anvendes via servicevilkårene; gennemgå SES-specifikke privacy features og overførsler, også med Frankfurt valgt.
Kilder: https://sinch.com/legal/terms-and-conditions/other-sinch-terms-conditions/data-processing-agreement/ ; https://sinch.com/legal/data-protection-agreement-sub-processors/ ; https://www.brevo.com/legal/termsofuse/ ; https://docs.aws.amazon.com/whitepapers/latest/navigating-gdpr-compliance/aws-data-processing-addendum-dpa.html
