import { describe, expect, it } from "vitest";
import { STORE_LOCKED_MESSAGE } from "../core/relateService";
import { catalogueErrorAlert } from "./welcome";

describe("welcome", () => {
  it("T12-A1 the locked message is shown as the alert title with no retry", () => {
    expect(catalogueErrorAlert(STORE_LOCKED_MESSAGE)).toEqual({ title: STORE_LOCKED_MESSAGE, text: "", retry: false });
  });

  it("T12-A1 other errors keep the setup failure alert with retry", () => {
    expect(catalogueErrorAlert("boom")).toEqual({
      title: "The catalogue could not be set up.",
      text: "boom Check your connection and try again.",
      retry: true,
    });
  });
});
