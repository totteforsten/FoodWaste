/**
 * Two-language UI. Strings are written inline as t("svenska", "English") so a
 * translation can never be missing. Swedish is the default.
 */
import type { Category, Destination, OutletType, Role } from "./domain";

export type Locale = "sv" | "en";
export const DEFAULT_LOCALE: Locale = "sv";
export type T = (sv: string, en: string, vars?: Record<string, string | number>) => string;

export function makeT(locale: Locale): T {
  return (sv, en, vars) => {
    let s = locale === "en" ? en : sv;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}

type L = Record<Locale, string>;
const l = (sv: string, en: string): L => ({ sv, en });

export const CATEGORY_LABEL: Record<Category, L> = {
  kitchen: l("Kök", "Kitchen"),
  storage: l("Lager", "Storage"),
  buffet: l("Buffé", "Buffet"),
  plate: l("Tallrik", "Plate"),
  crew: l("Personalmat", "Crew meals"),
  beverage: l("Dryck", "Beverage")
};
export const CATEGORY_HINT: Record<Category, L> = {
  kitchen: l("Rens, skal, felberedning", "Trim, peel, prep errors"),
  storage: l("Utgånget eller förskämt", "Expired or spoiled"),
  buffet: l("Tillagat men inte serverat", "Cooked but not served"),
  plate: l("Lämnat av gästen", "Left by the guest"),
  crew: l("Rester från personalmässen", "Leftovers from the crew mess"),
  beverage: l("Spill, linjerensning, utgånget", "Spill, line purge, expired")
};
export const REASON_LABEL: Record<string, L> = {
  trim: l("Rens, skal, ben", "Trim, peel, bones"),
  prep_error: l("Felberedning", "Prep error"),
  over_prep: l("För mycket förberett", "Over-prepared"),
  expired: l("Utgånget datum", "Past date"),
  spoiled: l("Förskämt", "Spoiled"),
  temperature: l("Bruten kylkedja", "Temperature abuse"),
  damaged: l("Skadad förpackning", "Damaged packaging"),
  end_of_service: l("Kvar efter servering", "Left after service"),
  overproduction: l("Överproduktion", "Overproduction"),
  display: l("Skyltmat", "Display food"),
  portion: l("För stor portion", "Portion too large"),
  disliked: l("Smakade inte", "Guest disliked"),
  sides: l("Tillbehör kvar", "Sides left"),
  leftovers: l("Rester", "Leftovers"),
  spill: l("Spill", "Spill"),
  line_purge: l("Linjerensning", "Line purge"),
  wrong_order: l("Felbeställning", "Wrong order")
};
export const DESTINATION_LABEL: Record<Destination, L> = {
  port_reception: l("Hamnmottagning", "Port reception facility"),
  biogas: l("Biogas / rötning", "Biogas / anaerobic digestion"),
  compost: l("Kompost", "Composting"),
  animal_feed: l("Djurfoder", "Animal feed"),
  donation: l("Donation", "Donation"),
  incineration: l("Förbränning", "Incineration"),
  landfill: l("Deponi", "Landfill"),
  sea_discharge: l("Utsläpp till havs", "Discharge at sea")
};
export const OUTLET_LABEL: Record<OutletType, L> = {
  buffet: l("Buffé", "Buffet"),
  a_la_carte: l("À la carte", "À la carte"),
  quick_service: l("Snabbservering", "Quick service"),
  cafe: l("Café", "Café"),
  bar: l("Bar", "Bar"),
  crew_mess: l("Personalmäss", "Crew mess"),
  galley: l("Kök / byssa", "Galley"),
  shop: l("Butik", "Shop")
};
export const ROLE_LABEL: Record<Role, L> = {
  admin: l("Administratör", "Administrator"),
  manager: l("Servicechef", "Service manager"),
  crew: l("Besättning", "Crew"),
  viewer: l("Läsare", "Viewer")
};
export const ROLE_HINT: Record<Role, L> = {
  admin: l("Ser och styr hela flottan", "Sees and manages the whole fleet"),
  manager: l("Sitt fartyg: besättning, turer, rapporter", "Own vessel: crew, voyages, reports"),
  crew: l("Registrerar svinn på sitt fartyg", "Registers waste on own vessel"),
  viewer: l("Läser allt, ändrar inget", "Reads everything, changes nothing")
};

export function label(map: Record<string, L>, key: string | null | undefined, locale: Locale): string {
  if (!key) return "–";
  return map[key]?.[locale] ?? key;
}
