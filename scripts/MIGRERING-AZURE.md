# Migrera JSF Flow till Azure dev

<!-- KODVERSION -->

Paketet innehåller verksamhetsdata från arbetskopian, inklusive personuppgifter, ritningar och lösenordshashar. Förvara och överför det i en åtkomstbegränsad kanal som IT har godkänt. Håll paketet utanför GitHub och webbserverns publika katalog. Anslutningssträngar, `.env` och aktiva inloggningssessioner ingår inte.

## 1. Förbered koden och ett privat mål

1. Hämta kodversionen som anges ovan från grenen `dev` på GitHub. Katalogskyddet ingår i koden. Servern läser en befintlig katalog direkt och skapar standarddata om katalogen saknas.
2. Förbered en separat dev-webbapp i Azure App Service med Node.js 22 och ett nytt Azure Storage-konto för dev. Container `orders` ska vara privat. Stäng av publik blobåtkomst på kontot och håll webbappen stoppad eller frånkopplad från mållagringen tills importen har verifierats. Importskriptet skapar containern om den saknas.
3. Se till att klienten som kör importen får nå lagringskontot. Lägg in dess anslutningssträng tillfälligt i den körande miljön som `JSF_NEW_AZURE_STORAGE_CONNECTION_STRING`, via IT:s hemlighetshantering. Kontonamnet ges separat på kommandoraden. Använd aldrig produktionslagring som destination för dev-importen.

## 2. Kontrollera och importera

Packa upp ZIP-filen i en privat arbetsmapp. Kör från den uppackade mappens rot med Node.js 22.9 eller senare.

```text
npm ci --ignore-scripts
npm run import:local-data
npm run import:local-data -- --apply NYTT_LAGRINGSKONTO
npm run import:local-data -- --verify NYTT_LAGRINGSKONTO
```

Kontrollen utan argument validerar SHA-256, storlekar, antal och filreferenser mot paketets manifest utan nätanslutning. Importen använder villkorade skrivningar, vägrar ett mål med avvikande eller oväntade blobbar och går att återuppta med samma paket. Verifieringen läser målet och rapporterar saknade, extra eller ändrade blobbar. Godkänt resultat är `identical` lika med `summary.filer` i manifestet och tre tomma avvikelselistor. Likadana SHA-256 för JSON-blobbarna bekräftar att deras poster och filreferenser också är identiska. Kontrollera ZIP-filens separata `.sha256` före uppackning.

## 3. Starta dev och verifiera funktionen

1. Sätt `AZURE_STORAGE_CONNECTION_STRING` i App Service till samma dev-lagring. Lämna `INITIAL_ADMIN_EMAIL` och `INITIAL_ADMIN_PASSWORD` tomma, eftersom användarkontona ingår. Sätt `ACS_CONNECTION_STRING` om miljön ska skicka ordermejl eller verifieringsmejl. Ange miljöns publika HTTPS-adress i `JSF_PUBLIC_ORIGIN`, exempelvis `https://skyltar-rjl.se`. Den används för verifieringslänkar och som tillåtet CORS-ursprung. Använd `npm start`, och `SCM_DO_BUILD_DURING_DEPLOYMENT=false` när det färdigbyggda GitHub Actions-paketet används.
2. Repoets GitHub Actions driftsätter från `main` med OIDC och `AZURE_WEBAPP_NAME`. IT behöver ett eget dev-mål och en driftsättningsväg som bygger den angivna kodversionen. `public/` i detta paket innehåller de statiska resurser som de importerade posterna refererar till. Hämta den kompletta webbappen och återstående standardresurser från kodrepot.
3. Efter första starten, kör `--verify` igen innan användare börjar spara. Logga in på nytt med ett befintligt admin- och beställarkonto. Kontrollera julbannern, startsidesbilderna, artikelpriser och produktbilder, ett projekt och en ritning, en arkiverad korrektur-PDF, orderhistorik samt att beställare ser rätt poster. Kontrollera även att standardbilderna från kodrepot laddas. Efter att användarna börjat spara ska avsiktliga ändringar ge avvikelser mot snapshotsummorna.

## Fortsätt testa lokalt med samma dev-data

När importen till dev är verifierad kan IT ge den lokala appen åtkomst till samma dev-lagring. Lägg utvecklingskontots anslutningssträng som `AZURE_STORAGE_CONNECTION_STRING` i den ignorerade `.env`-filen och starta med `npm run dev`. Gör en provändring i dev och kontrollera den efter en omstart. Lokal utveckling och publicerad dev använder då samma data, även efter nya Git-pushar. Använd ett separat lagringskonto för produktion och planera en kontrollerad dataöverföring dit med IT om dev-data ska följa med vid lansering.

Utan Azure-anslutning sparar `npm run dev` i den Git-ignorerade mappen `.jsf-dev-data` i projektroten. Vid första starten läses den befintliga startkopian in från `server/`. Senare starter använder de sparade uppgifterna, inklusive ordrar, artiklar, projekt, ritningar, symboler, konton och filer.

När IT ska flytta data från det lokala utvecklingsläget till Azure, stoppa den lokala servern efter sista sparningen. Skapa ett nytt migrationspaket från den aktuella lagringen. Använd en privat målmapp utanför Git-projektet.

```text
node scripts/import-local-data.js --dev-data
node scripts/package-local-data.js --dev-data "C:\Sökväg\UtanförGit\jsf-flow-dev.zip"
```

IT kan också migrera direkt från arbetskopian med `node scripts/import-local-data.js --dev-data --apply NYTT_LAGRINGSKONTO` och verifiera med samma kommando och `--verify`. Använd miljövariabeln från steg 1. Gå igenom utvecklingskontona före överföringen. Om testkontot `admin@jsf.test` finns, se till att det finns ett riktigt administratörskonto och inaktivera testkontot inför flytten.

## Om underlaget

`manifest.json` anger källfil, målblob, filstorlek och SHA-256. `resurskontroll.json` redovisar statiska filer, relativa API-referenser samt eventuella anmärkningar. En localhost-adress förekommer i namnet på en Dibond-symbol. Bildens faktiska resursväg har verifierats och är relativ. Visningsnamnet är bevarat byte för byte, precis som resten av verksamhetsdatan.

Det här paketet ersätter tidigare migrationspaket inför en ny installation. Om en tidigare version redan har importerats, stäm av mållagringen med den som ansvarar för miljön före import. Aktuella antal och källfiler finns i manifestet.
