import { describe, expect, it } from "vitest";
import { compact } from "./format";

describe("compact amounts", () => {
  it("show in the next unit once they round up to 1,000", () => {
    expect(compact(999.6)).toBe("$1K");
    expect(compact(999_700)).toBe("$1M");
    expect(compact(999_600_000)).toBe("$1B");
  });

  it("keep their unit below that", () => {
    expect(compact(999_499)).toBe("$999K");
    expect(compact(1_250_000)).toBe("$1.3M");
  });

  it("have no minus sign once they round to zero", () => {
    expect(compact(-0.4)).toBe("$0");
    expect(compact(-850_000)).toBe("−$850K");
  });
});
