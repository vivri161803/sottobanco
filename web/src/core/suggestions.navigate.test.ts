import { describe, expect, it } from "vitest";
import { navigatePreferences, type CatalogueFilters, type OnboardingPreferences } from "./suggestions";

const initial = { languages: ["eng"], genres: ["literary", "scifi", "poetry"] };
const start: OnboardingPreferences = { ...initial, languagesChosen: false, genresChosen: false };
const german: CatalogueFilters = { languages: ["ger"], genres: ["crime"] };
const french: CatalogueFilters = { languages: ["fre"], genres: ["fantasy"] };

describe("T70 navigazione dei passi 2 e 3 dell'onboarding", () => {
  it("T70-A3 arrivando al passo 2 senza scelte le lingue dei filtri sono selezionate", () => {
    const next = navigatePreferences(1, 2, german, start, initial);
    expect(next.languages).toEqual(["ger"]);
    expect(next.languagesChosen).toBe(false);
  });

  it("T70-A3 arrivando al passo 3 senza scelte i generi dei filtri sono selezionati", () => {
    const atTwo = navigatePreferences(1, 2, german, start, initial);
    const atThree = navigatePreferences(2, 3, german, atTwo, initial);
    expect(atThree.genres).toEqual(["crime"]);
    expect(atThree.languagesChosen).toBe(true);
    expect(atThree.genresChosen).toBe(false);
  });

  it("T70-A3 senza filtri restano i valori iniziali", () => {
    const empty: CatalogueFilters = { languages: [], genres: [] };
    const atTwo = navigatePreferences(1, 2, empty, start, initial);
    const atThree = navigatePreferences(2, 3, empty, atTwo, initial);
    expect(atThree.languages).toEqual(initial.languages);
    expect(atThree.genres).toEqual(initial.genres);
  });

  it("T70-A3 tornare indietro dal passo 2 senza avanzare lascia la lingua da scegliere", () => {
    const atTwo = navigatePreferences(1, 2, german, start, initial);
    const back = navigatePreferences(2, 1, german, atTwo, initial);
    const again = navigatePreferences(1, 2, french, back, initial);
    expect(back.languagesChosen).toBe(false);
    expect(again.languages).toEqual(["fre"]);
  });

  it("T70-A4 dopo aver scelto ai passi 2 e 3, cambiare i filtri al passo 1 non tocca le scelte", () => {
    const atTwo = navigatePreferences(1, 2, german, start, initial);
    const mine = { ...atTwo, languages: ["ger", "ita"] };
    const atThree = navigatePreferences(2, 3, german, mine, initial);
    const myGenres = { ...atThree, genres: ["crime", "horror"] };
    const atFour = navigatePreferences(3, 4, german, myGenres, initial);
    const backToThree = navigatePreferences(4, 3, german, atFour, initial);
    const backToTwo = navigatePreferences(3, 2, german, backToThree, initial);
    const backToOne = navigatePreferences(2, 1, german, backToTwo, initial);
    const twoAgain = navigatePreferences(1, 2, french, backToOne, initial);
    const threeAgain = navigatePreferences(2, 3, french, twoAgain, initial);
    expect(threeAgain.languages).toEqual(["ger", "ita"]);
    expect(threeAgain.genres).toEqual(["crime", "horror"]);
  });

  it("T70-A4 una lingua scelta segnata dalla schermata resta anche senza avanzare", () => {
    const chosen: OnboardingPreferences = { ...start, languages: ["spa"], languagesChosen: true };
    const next = navigatePreferences(1, 2, german, chosen, initial);
    expect(next.languages).toEqual(["spa"]);
  });

  it("T70-A4 non modifica gli argomenti e restituisce array nuovi", () => {
    const current: OnboardingPreferences = { ...start, languages: ["eng"], genres: ["scifi"] };
    const snapshot = JSON.stringify({ current, german, initial });
    const next = navigatePreferences(1, 2, german, current, initial);
    expect(JSON.stringify({ current, german, initial })).toBe(snapshot);
    expect(next.languages).not.toBe(german.languages);
    expect(next.genres).not.toBe(current.genres);
  });
});
