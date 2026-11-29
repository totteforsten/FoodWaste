# FerryWaste

Matsvinn ombord – registrera, följ upp och minska. Ett komplett system för mat- och dryckessvinn på färjor: kök, lager, buffé, tallrik, personalmat och dryck, per fartyg, serveringsställe och tur.

**Next.js 14 · Postgres · Vercel.** Svenska som standard, engelska som val per användare.

> Färgerna är inspirerade av Stena Lines publika profil men är ungefärliga, inte officiella varumärkesfärger.

## Kom igång på Vercel (ca 10 minuter)

1. **Importera repot** i Vercel (Add New → Project). Inga inställningar behöver ändras.
2. **Lägg till en databas:** projektet → *Storage* → *Create Database* → **Neon (Postgres)**, välj en EU-region och koppla den till projektet. `DATABASE_URL` skapas automatiskt.
3. **Deploya om** (Deployments → Redeploy) så att appen får variabeln.
4. **Öppna sajten.** Tabellerna skapas automatiskt och ni möts av en guide: skapa ert konto, eller välj *Utforska med demodata* för att titta runt först.
5. Gör uppsättningen direkt efter deploy – den som öppnar en tom installation först blir administratör.

Valfritt: sätt `CRON_SECRET` (valfri lång slumpsträng) för att aktivera nattjobbet som städar sessioner och skickar daglig sammanfattning till webhooks.

Vilken Postgres som helst fungerar (Neon, Supabase, RDS, egen server) – appen behöver bara `DATABASE_URL`.

## Köra lokalt

```bash
npm install
npm run dev        # http://localhost:3000
```

Utan `DATABASE_URL` används en inbyggd Postgres (PGlite) som sparar i `./.data` – ingen installation behövs. Sätt `DATABASE_URL` i `.env.local` för att köra mot en riktig databas.

## Så används det

| Roll | Ser | Gör |
| --- | --- | --- |
| **Besättning** | Registrera + sin egen dag | Registrerar svinn, ångrar egna registreringar |
| **Servicechef** | Sitt fartyg | Allt ovan + rättar registreringar, fyller i gäster per tur, lägger till besättning och serveringsställen, rapporter |
| **Administratör** | Hela flottan | Allt ovan + fartyg, användare, produkter, mål, integrationer |
| **Läsare** | Hela flottan | Läser allt, ändrar inget (t.ex. hållbarhetsansvarig) |

**Registrera** är tre tryck: typ → mängd → spara. Serveringsstället väljs automatiskt och kommer ihåg senaste valet. Orsak, produkt, kärl (tomvikten dras av), foto och anteckning är valfria. Fungerar med tangentbord och offline – registreringar köas i enheten och skickas när nätet är tillbaka.

**Station (delad surfplatta):** en servicechef gör surfplattan i byssan till en station under Inställningar. Därefter loggar besättningen in genom att trycka på sitt namn och slå en fyrsiffrig PIN-kod.

**Gram per gäst** är huvudnyckeltalet. Det kräver antal gäster som åt per tur – fylls i under *Turer & gäster* eller skickas in från boknings-/kassasystemet via API:et.

**Översikten** har en enkel vy (nyckeltal, mål, det viktigaste just nu, trend, typ av svinn) och en detaljerad vy (serveringsställen, orsaker, produkter, veckodagar).

**Rapporter:** måluppfyllelse, andel till återvinning, andel som går att undvika, samt CSV-exporter: alla registreringar, FLW-standarden (hållbarhetsredovisning), underlag till MARPOL Annex V avfallsdagbok (kategori B) och ekonomi.

## Integrationer

Skapa API-nycklar och webhooks under *Integrationer* i appen. OpenAPI-beskrivning finns på `/api/v1/openapi.json`.

| Metod | Adress | Gör |
| --- | --- | --- |
| GET | `/api/v1/vessels` | Fartyg och serveringsställen med id:n |
| GET · POST | `/api/v1/waste` | Lista / registrera svinn (`clientId` gör omsändningar ofarliga) |
| DELETE | `/api/v1/waste/{id}` | Ta bort en registrering |
| GET · POST | `/api/v1/voyages` | Lista / skapa eller uppdatera turer (matchas på fartyg + turnummer) |
| GET | `/api/v1/products` | Produkter |
| GET | `/api/v1/kpis` | Nyckeltal, trend och fördelningar |
| GET | `/api/v1/exports/{entries,flw,marpol,finance}` | CSV (`excel=1` ger semikolon och decimalkomma) |

```bash
curl -X POST https://er-app.vercel.app/api/v1/waste \
  -H "X-API-Key: fw_..." -H "Content-Type: application/json" \
  -d '{"outletId":"<id>","category":"buffet","quantity":4.2,"unit":"kg","clientId":"scale-7-000123"}'
```

Webhooks (`waste.created`, `waste.deleted`, `voyage.updated`, `summary.daily`) signeras i `X-FerryWaste-Signature: sha256=<HMAC-SHA256 av råa bodyn med webhookens hemlighet>`.

## Begrepp och antaganden

- **Typer:** Kök, Lager, Buffé, Tallrik, Personalmat, Dryck. Exporterna mappar dem till FLW-standardens skeden (före/efter konsument).
- **Gäst (cover):** en serverad måltid. En passagerare som äter två gånger är två gäster.
- **Riktvärde 115 g per gäst:** International Food Waste Coalitions snitt för restaurang och storkök (2021). Används som förvalt startvärde; målet är förvalt 60 g. Båda ändras under Inställningar.
- **CO₂e:** förvalt 2,5 kg CO₂e per kg svinn. Det är en schablon – byt till er egen granskade faktor.
- **Kostnad:** produktens kostnad per kg om en produkt valts, annars organisationens standardkostnad.
- **MARPOL-exporten** är ett underlag (kg och uppskattad m³ vid 600 kg/m³ per fartyg, dag och metod). Position, kvittonummer och signatur fylls i ombord; den ersätter inte avfallsdagboken.

## Teknik

```
src/app/(auth)        inloggning, uppsättningsguide
src/app/(app)         översikt, registrera, registreringar, turer, rapporter, administration
src/app/api/v1        integrations-API
src/app/actions.ts    alla ändringar från gränssnittet (server actions)
src/lib/db            schema, migreringar (körs automatiskt), anslutning
src/lib/auth.ts       lösenord/PIN (scrypt), sessioner, stationer, låsning efter 5 felförsök
src/lib/stats.ts      nyckeltal direkt i SQL
src/lib/waste.ts      regler för registreringar (delas av gränssnitt och API)
public/sw.js          offline-stöd
```

Säkerhet i korthet: sessioner är slumpade tokens som lagras hashade, cookies är `httpOnly`, alla frågor är avgränsade till organisationen och servicechefer/besättning till sitt fartyg, API-nycklar lagras hashade och visas en gång.

Inte med ännu: e-postutskick (t.ex. veckorapport och "glömt lösenord" – en administratör sätter nytt lösenord under Användare), inloggning via företagets SSO, och direktkoppling mot specifika kassasystem (görs via API:et).
