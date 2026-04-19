import { describe, it } from "vitest";

describe("brides-schema", () => {
  it.skip("unit coverage arrives when a helper surfaces", () => {
    // Slice 1 only changes the DB schema, TS types, and one edge-fn contract.
    // Type-level checks happen at tsc; behavioural checks live in the Deno test
    // for generate-fitting. No frontend unit surface in this slice.
  });
});
