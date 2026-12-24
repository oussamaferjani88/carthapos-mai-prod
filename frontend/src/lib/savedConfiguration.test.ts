import { describe, expect, it } from "vitest";
import { savedConfiguration } from "./savedConfiguration";
import { savedConfiguration as adminVersion } from "../../../admin/src/lib/savedConfiguration.js";

const design = { businessName: "Café", primaryColor: "#0f766e", layoutDocument: { schemaVersion: 1, pages: [{ id: "a" }] } };
const row = { id: "c1", licenseId: "l1", businessName: "Café", primaryColor: "#0f766e", logo: null, rawConfig: design };

describe.each([["portal", savedConfiguration], ["admin", adminVersion]])("savedConfiguration (%s)", (_, read) => {
  it("gives the layout back, without the row's own ids", () => {
    expect(read({ configuration: row })).toEqual(design);
  });
  it("reads a design saved under `configuration`", () => {
    expect(read({ configuration: { ...row, rawConfig: { sector: "cafe", configuration: design } } })).toEqual(design);
  });
  it("recovers the layout of a copy saved inside another row; what was changed since wins", () => {
    const copy = { configuration: { ...row, rawConfig: { ...row, primaryColor: "#111111" } } };
    expect(read(copy).layoutDocument).toEqual(design.layoutDocument);
    const edited = { ...row, layoutDocument: { schemaVersion: 1, pages: [] } };
    expect(read({ configuration: { ...row, rawConfig: edited } }).layoutDocument).toEqual({ schemaVersion: 1, pages: [] });
  });
  it("reads a licence without a snapshot from its columns, or without any configuration", () => {
    expect(read({ configuration: { ...row, rawConfig: null } })).toEqual({ businessName: "Café", primaryColor: "#0f766e" });
    expect(read({})).toEqual({});
  });
});
