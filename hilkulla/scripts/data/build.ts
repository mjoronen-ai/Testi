/** Rebuilds data/datasets/. Run all with `npm run data`, or name some: `npm run data -- countries`. */
import { buildCountries } from "./countries.ts";
import { buildElements } from "./elements.ts";
import { buildEuMembers } from "./eu.ts";
import { buildFilms } from "./films.ts";
import { buildIslands, buildMountains, buildRivers } from "./geography.ts";
import { buildMunicipalities } from "./municipalities.ts";
import { buildOlympicCities } from "./olympics.ts";
import { buildLanguages } from "./languages.ts";
import { buildPresidents } from "./presidents.ts";

const builders: Record<string, () => Promise<void>> = {
  countries: buildCountries,
  languages: buildLanguages,
  elements: buildElements,
  presidents: buildPresidents,
  films: buildFilms,
  mountains: buildMountains,
  rivers: buildRivers,
  islands: buildIslands,
  municipalities: buildMunicipalities,
  "eu-members": buildEuMembers,
  "olympic-cities": buildOlympicCities,
};

const wanted = process.argv.slice(2).filter((a) => !a.startsWith("--"));
for (const name of wanted.length ? wanted : Object.keys(builders)) {
  const build = builders[name];
  if (!build) throw new Error(`unknown dataset ${name}; known: ${Object.keys(builders).join(", ")}`);
  await build();
}
