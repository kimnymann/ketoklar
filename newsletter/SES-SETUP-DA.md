# Amazon SES — integration og lancering (19. december 2026)

Status: valgt arkitektur, isoleret adapter, ingen produktionsændringer.

## Implementeret
- ses-adapter.mjs: valideret SES v2 SendEmail-payload, én modtager, egne RFC 8058-headere, UTF-8, konfigurationssæt og opaque delivery_id-tag. Ingen SES-kontaktliste.
- Sender er disabled som standard. Kræver en injiceret transport og atomar, vedvarende reservation. Hvis reservation nægtes, foretages intet kald.
- Ukendt resultat markeres unknown; ingen automatisk retry. Reservation skal forblive forbrugt indtil sikker afklaring.
- Otte mock-scenarier kørt med samme funktionsdefinitioner som gemt i ses-adapter.mjs og ses-adapter.test.mjs. Test af faktiske AWS/Worker-kald, SDK, D1 og mailklienter er IKKE udført. Genkør lokalt med node --test newsletter/ses-adapter.test.mjs.
- Eksisterende core.mjs er synkron in-memory reference. Adapteren er asynkron; den må IKKE tilsluttes den eksisterende reference uden at ændre dispatch, vedvarende tilstand og reconcile.

## Konto (ejer)
1. Log på https://console.aws.amazon.com/ses/ eller opret AWS-konto direkte hos AWS. Ingen root-login, betalingskort eller nøgler i chat eller GitHub. Aktivér MFA.
2. Vælg Frankfurt (eu-central-1). Kontrollér À la carte, ingen betalte tilvalg, verificér aktuelle priser og databehandleraftale. Kontroller eksisterende identiteter, konfigurationssæt og kvoter først.
3. Opret/verificér afsenderidentitet efter særskilt DNS-godkendelse. Bevar eksisterende MX/SPF/DMARC; tilføj kun verificerede DKIM-poster. Afsender og reply-to skal godkendes; SES opretter ikke en indbakke.
4. Anmod om production access som MARKETING med https://ketoklar.dk og eksisterende fungerende kontaktmail. Beskriv reelt opt-in, afmelding og bounce/complaint-håndtering; lov ikke funktioner før de er implementeret. AWS-godkendelse er ekstern.
5. Opret mindst privilegeret afsenderidentitet med ses:SendEmail begrænset til relevant identitet. Læg credentials direkte i Worker secrets (aldrig GitHub eller chat). Ingen credentials i staging før tilladt.

## Udvikling før idriftsættelse
- Separat Worker med D1 og testmiljø, ingen produktionsbindinger indtil godkendelse.
- Anvend officiel SESv2Client + SendEmailCommand (region eu-central-1, maxAttempts: 1) eller tilsvarende gennemgået signer; installer/pin afhængigheder og test Worker-kompatibilitet. Injicér sendCommand: payload => client.send(new SendEmailCommand(payload)). Adapteren alene kan ikke sende uden denne wiring.
- Implementér atomar D1-reservation: global dags-/månedskvote for samtlige mailtyper, unik delivery_id, ny kontrol af samtykke og generation umiddelbart før dispatch, fail closed. Forbrugsloft skal godkendes, AWS budgetadvarsler er ikke hårde lofter. Behold ukendte forsøg i kvoteforbruget.
- Gør subscriberflows og dispatch asynkrone og vedvarende. Implementér sikre one-click POST, bekræftelsesside, præference-link, rate-limit, Turnstile, og dataretention. Skabeloner til confirm/manage er endnu ikke wired.
- Konfigurationssæt med bounce/complaint og send/delivery/reject events. Brug autentificeret, replay-sikker modtagelse af AWS-hændelser, deduplikering og suppression. Ingen åbnings-/kliktracking. Test DKIM-signatur af unsubscribe-headere. Ingen blind retry af unknown.
- Integrer godkendt publiceret indhold, administrationsadgang og manuel godkendelse af første udsendelser. Ingen cron før endelig godkendelse.
- Verificér DKIM/SPF/DMARC, tests med simulator/staging, fuldt Astro-build, concurrency, budget, token/consent, privatlivspolitik og rollback.

## Godkendelser der mangler
- AWS-konto/adgang, variabel forbrugsgrænse, afsender/reply-to, endelig samtykketekst og retention, staging/DNS og lancering.
- Ingen fast abonnementspris eller betalte ekstra produkter. Ingen virkelige mails eller produktionsændringer er foretaget.

## Officielle referencer
- https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html
- https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html
- https://docs.aws.amazon.com/ses/latest/dg/sending-email-subscription-management.html
- https://aws.amazon.com/ses/pricing/
