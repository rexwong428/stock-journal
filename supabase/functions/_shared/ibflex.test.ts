import { describe, expect, it } from "vitest";
import { buildTrades, etToUtcIso, parseFlexResponse, type FlexExecution } from "./ibflex";

const SEND_REQUEST_OK = `<FlexStatementResponse timestamp="10 August, 2026 09:30 AM EDT">
<Status>Success</Status>
<ReferenceCode>1234567890</ReferenceCode>
<Url>https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement</Url>
</FlexStatementResponse>`;

const IN_PROGRESS = `<FlexStatementResponse timestamp="10 August, 2026 09:30 AM EDT">
<Status>Warn</Status>
<ErrorCode>1019</ErrorCode>
<ErrorMessage>Statement generation in progress. Please try again shortly.</ErrorMessage>
</FlexStatementResponse>`;

const BAD_TOKEN = `<FlexStatementResponse timestamp="10 August, 2026 09:30 AM EDT">
<Status>Fail</Status>
<ErrorCode>1012</ErrorCode>
<ErrorMessage>Token has expired.</ErrorMessage>
</FlexStatementResponse>`;

const STATEMENT = `<FlexQueryResponse queryName="journal" type="AF">
<FlexStatements count="1">
<FlexStatement accountId="U1234567" fromDate="20260101" toDate="20260810" period="YearToDate" whenGenerated="20260810;093000">
<Trades>
<Trade accountId="U1234567" symbol="AAPL" assetCategory="STK" currency="USD" tradeID="111" ibExecID="exec-1" orderID="900" buySell="BUY" quantity="100" tradePrice="150" ibCommission="-1" tradeDate="20260305" dateTime="20260305;093000" multiplier="1" levelOfDetail="EXECUTION" />
<Trade accountId="U1234567" symbol="AAPL" assetCategory="STK" currency="USD" tradeID="112" ibExecID="exec-2" orderID="901" buySell="SELL" quantity="-100" tradePrice="160" ibCommission="-1" tradeDate="20260310" dateTime="20260310;140000" multiplier="1" levelOfDetail="EXECUTION" />
<Trade accountId="U1234567" symbol="SPY" assetCategory="OPT" currency="USD" tradeID="113" ibExecID="exec-3" buySell="BUY" quantity="1" tradePrice="2.5" ibCommission="-0.65" tradeDate="20260310" dateTime="20260310;100000" multiplier="100" levelOfDetail="EXECUTION" />
<Trade accountId="U1234567" symbol="AAPL" assetCategory="STK" currency="USD" tradeID="114" ibExecID="exec-4" orderID="902" buySell="BUY" quantity="50" tradePrice="155" ibCommission="-0.5" tradeDate="20260401" dateTime="20260401;103000" multiplier="1" levelOfDetail="ORDER" />
</Trades>
</FlexStatement>
</FlexStatements>
</FlexQueryResponse>`;

function exec(partial: Partial<FlexExecution> & Pick<FlexExecution, "execId" | "side" | "quantity" | "price">): FlexExecution {
  return {
    tradeId: null,
    orderId: null,
    symbol: "AAPL",
    assetClass: "STK",
    currency: "USD",
    commission: 0,
    multiplier: 1,
    openClose: null,
    executedAt: "2026-03-05T14:30:00.000Z",
    ...partial,
  };
}

describe("etToUtcIso", () => {
  it("applies EDT (-4) in summer", () => {
    expect(etToUtcIso("20260806", "093015")).toBe("2026-08-06T13:30:15.000Z");
  });
  it("applies EST (-5) in winter", () => {
    expect(etToUtcIso("20260115", "093015")).toBe("2026-01-15T14:30:15.000Z");
  });
  it("handles dashed dates and colon times", () => {
    expect(etToUtcIso("2026-08-06", "09:30:15")).toBe("2026-08-06T13:30:15.000Z");
  });
  it("uses EST before 2am on the March transition day and EDT after", () => {
    // 2026-03-08 is the second Sunday of March.
    expect(etToUtcIso("20260308", "003000")).toBe("2026-03-08T05:30:00.000Z"); // still EST
    expect(etToUtcIso("20260308", "093000")).toBe("2026-03-08T13:30:00.000Z"); // EDT
  });
  it("uses EDT before the 2am November transition and EST after", () => {
    // 2026-11-01 is the first Sunday of November.
    expect(etToUtcIso("20261101", "003000")).toBe("2026-11-01T04:30:00.000Z"); // still EDT
    expect(etToUtcIso("20261101", "093000")).toBe("2026-11-01T14:30:00.000Z"); // EST
  });
});

describe("parseFlexResponse", () => {
  it("reads a successful SendRequest response", () => {
    const r = parseFlexResponse(SEND_REQUEST_OK);
    expect(r.status).toBe("success");
    expect(r.referenceCode).toBe("1234567890");
    expect(r.url).toContain("GetStatement");
  });

  it("flags in-progress statements as pending", () => {
    const r = parseFlexResponse(IN_PROGRESS);
    expect(r.status).toBe("pending");
    expect(r.errorCode).toBe("1019");
  });

  it("flags token errors as fatal", () => {
    const r = parseFlexResponse(BAD_TOKEN);
    expect(r.status).toBe("error");
    expect(r.errorMessage).toContain("expired");
  });

  it("extracts stock executions, skipping non-stock and non-execution rows", () => {
    const r = parseFlexResponse(STATEMENT);
    expect(r.status).toBe("success");
    expect(r.executions).toHaveLength(2);
    expect(r.skippedNonStock).toBe(1);
    const [buy, sell] = r.executions;
    expect(buy.execId).toBe("exec-1");
    expect(buy.side).toBe("BUY");
    expect(buy.quantity).toBe(100);
    expect(buy.commission).toBe(1);
    expect(buy.executedAt).toBe("2026-03-05T14:30:00.000Z"); // EST
    expect(sell.side).toBe("SELL");
    expect(sell.quantity).toBe(100);
  });

  it("skips zero-quantity oddities instead of poisoning the batch", () => {
    const xml = `<FlexQueryResponse type="AF"><FlexStatements count="1"><FlexStatement>
<Trades><Trade symbol="AAPL" assetCategory="STK" ibExecID="z1" buySell="BUY" quantity="0" tradePrice="10" tradeDate="20260305" levelOfDetail="EXECUTION" /></Trades>
</FlexStatement></FlexStatements></FlexQueryResponse>`;
    const r = parseFlexResponse(xml);
    expect(r.executions).toHaveLength(0);
    expect(r.skippedZeroQty).toBe(1);
  });
});

describe("buildTrades", () => {
  it("builds a simple closed long round trip", () => {
    const trades = buildTrades([
      exec({ execId: "e1", side: "BUY", quantity: 100, price: 150, commission: 1, executedAt: "2026-03-05T14:30:00.000Z" }),
      exec({ execId: "e2", side: "SELL", quantity: 100, price: 160, commission: 1, executedAt: "2026-03-10T19:00:00.000Z" }),
    ]);
    expect(trades).toHaveLength(1);
    const t = trades[0];
    expect(t.direction).toBe("long");
    expect(t.status).toBe("closed");
    expect(t.entryPrice).toBe(150);
    expect(t.exitPrice).toBe(160);
    expect(t.quantity).toBe(100);
    expect(t.pnl).toBe(998); // 1000 gross − 2 commission
    expect(t.entryDate).toBe("2026-03-05");
    expect(t.exitDate).toBe("2026-03-10");
    expect(t.importKey).toBe("e1");
  });

  it("averages scale-ins", () => {
    const trades = buildTrades([
      exec({ execId: "e1", side: "BUY", quantity: 100, price: 100, executedAt: "2026-03-05T14:30:00.000Z" }),
      exec({ execId: "e2", side: "BUY", quantity: 100, price: 110, executedAt: "2026-03-06T14:30:00.000Z" }),
      exec({ execId: "e3", side: "SELL", quantity: 200, price: 120, executedAt: "2026-03-07T14:30:00.000Z" }),
    ]);
    expect(trades).toHaveLength(1);
    expect(trades[0].entryPrice).toBe(105);
    expect(trades[0].quantity).toBe(200);
    expect(trades[0].pnl).toBe(3000);
  });

  it("keeps partially exited positions open without P/L", () => {
    const trades = buildTrades([
      exec({ execId: "e1", side: "BUY", quantity: 100, price: 100, executedAt: "2026-03-05T14:30:00.000Z" }),
      exec({ execId: "e2", side: "SELL", quantity: 40, price: 110, executedAt: "2026-03-06T14:30:00.000Z" }),
    ]);
    expect(trades).toHaveLength(1);
    expect(trades[0].status).toBe("open");
    expect(trades[0].pnl).toBeNull();
    expect(trades[0].quantity).toBe(100);
  });

  it("splits a flip into a closed round and a new open short", () => {
    const trades = buildTrades([
      exec({ execId: "e1", side: "BUY", quantity: 100, price: 100, commission: 1, executedAt: "2026-03-05T14:30:00.000Z" }),
      exec({ execId: "e2", side: "SELL", quantity: 150, price: 110, commission: 1.5, executedAt: "2026-03-06T14:30:00.000Z" }),
    ]);
    expect(trades).toHaveLength(2);
    const closed = trades.find((t) => t.status === "closed")!;
    const open = trades.find((t) => t.status === "open")!;
    expect(closed.direction).toBe("long");
    // 100 * (110 − 100) = 1000 gross − (1 + 1.0 of the sell's pro-rata) = 998
    expect(closed.pnl).toBe(998);
    expect(open.direction).toBe("short");
    expect(open.quantity).toBe(50);
    expect(open.importKey).toBe("e2#1");
  });

  it("builds short round trips with inverted P/L", () => {
    const trades = buildTrades([
      exec({ execId: "e1", side: "SELL", quantity: 10, price: 100, executedAt: "2026-03-05T14:30:00.000Z" }),
      exec({ execId: "e2", side: "BUY", quantity: 10, price: 90, executedAt: "2026-03-06T14:30:00.000Z" }),
    ]);
    expect(trades).toHaveLength(1);
    expect(trades[0].direction).toBe("short");
    expect(trades[0].pnl).toBe(100);
  });

  it("keeps separate symbols separate", () => {
    const trades = buildTrades([
      exec({ execId: "e1", side: "BUY", quantity: 10, price: 100 }),
      exec({ execId: "e2", symbol: "TSLA", side: "BUY", quantity: 5, price: 200 }),
    ]);
    expect(trades).toHaveLength(2);
    expect(trades.every((t) => t.status === "open")).toBe(true);
  });

  it("closes fractional-share round trips despite float accumulation", () => {
    const trades = buildTrades([
      exec({ execId: "e1", side: "BUY", quantity: 0.1, price: 100, executedAt: "2026-03-05T14:30:00.000Z" }),
      exec({ execId: "e2", side: "BUY", quantity: 0.2, price: 100, executedAt: "2026-03-06T14:30:00.000Z" }),
      exec({ execId: "e3", side: "SELL", quantity: 0.3, price: 110, executedAt: "2026-03-07T14:30:00.000Z" }),
    ]);
    expect(trades).toHaveLength(1);
    expect(trades[0].status).toBe("closed");
    expect(trades[0].quantity).toBeCloseTo(0.3);
    expect(trades[0].pnl).toBeCloseTo(3);
  });

  it("tie-breaks same-second fills by numeric tradeID, not execId", () => {
    // Scalp: BUY then SELL in the same second; the sell's execId sorts first
    // lexicographically but its tradeID is higher.
    const trades = buildTrades([
      exec({ execId: "ff-2", tradeId: "1001", side: "BUY", quantity: 100, price: 150, executedAt: "2026-03-05T15:00:00.000Z" }),
      exec({ execId: "aa-1", tradeId: "1002", side: "SELL", quantity: 100, price: 150.1, executedAt: "2026-03-05T15:00:00.000Z" }),
    ]);
    expect(trades).toHaveLength(1);
    expect(trades[0].direction).toBe("long");
    expect(trades[0].pnl).toBeCloseTo(10);
  });

  it("skips orphan exits (close fills whose entry predates visible history)", () => {
    const orphans: Array<[string, number]> = [];
    const trades = buildTrades(
      [exec({ execId: "e1", side: "SELL", quantity: 100, price: 110, openClose: "C" })],
      { onOrphanExit: (symbol, qty) => orphans.push([symbol, qty]) },
    );
    expect(trades).toHaveLength(0);
    expect(orphans).toEqual([["AAPL", 100]]);
  });

  it("still opens a short for unflagged sells from flat (no openClose data)", () => {
    const trades = buildTrades([exec({ execId: "e1", side: "SELL", quantity: 100, price: 110 })]);
    expect(trades).toHaveLength(1);
    expect(trades[0].direction).toBe("short");
  });
});
