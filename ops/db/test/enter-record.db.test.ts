// PA-02, Data Design 09, "Records that a person enters" and "Facts that a person states": what an entry writes, what is
// similar to it, what it is refused for, and whose health it concerns.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { itemCalls } from "./item-calls.ts";
import { cad, invalid, recordCalls } from "./record-calls.ts";
import type { Row } from "./rows.ts";
import { type Actor, seedMember } from "./seed.ts";
import { keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("enter_record");
const who = (id: string) => db.seed.actors[id] as Actor;
const person = (id: string) => db.seed.subjects[id] as string;
const { enter, entered, near, choices, rows, row, versions, dates, count } = recordCalls(db);
const { itemOf, make, logged } = itemCalls(db);
beforeAll(async () => {
  await keepSessions(db.admin);
  db.seed.actors.other = (await seedMember(db.admin, who("U-A1"), {})) as Actor;
});
const stale = (...ids: string[]) => ({
  outcome: "stale_version",
  current: { fields: { similar: ids.map((id) => expect.objectContaining({ id })) } },
});
const evidence = async (id: unknown) =>
  (await db.admin.query("select kind, stated_by, written_for from source.evidence where evidence_id = $1", [id]))
    .rows[0];
const eventOf = async (id: string) =>
  (
    await db.admin.query(
      `select e.kind, e.subject_id, e.service_code, e.state, e.domain, v.title, v.starts_at, v.due_on, v.fields, ops.marker_key(e.health_subject_id, e.health_also) as persons,
         (select jsonb_agg(jsonb_build_object('case', l.case_id, 'part', l.part)) from knowledge.case_link l where l.event_id = e.event_id) as cases,
         (select jsonb_agg(x.role) from life.event_evidence x where x.event_id = e.event_id) as roles
       from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = $1`,
      [id],
    )
  ).rows[0];

describe("a log entry and a case", () => {
  it("is an event with its first version, the statement of the person and a line of the log", async () => {
    const answer = await enter("decision", {
      what: "Keep the winter tires",
      when: "2027-03-09",
      note: "One more year",
    });
    expect(answer).toMatchObject({
      outcome: "committed",
      data: { kind: "event", row_version: 1, disposition: "created", dates: [] },
    });
    const id = answer.data.id;
    expect(await eventOf(id)).toMatchObject({
      ...{ kind: "decision", title: "Keep the winter tires", state: "confirmed", due_on: null, starts_at: null },
      ...{
        fields: { first: "2027-03-09", last: "2027-03-09", note: "One more year" },
        persons: [],
        cases: null,
        roles: ["support"],
      },
    });
    expect(await logged(id)).toEqual(["event.created"]);
  });

  it("keeps an instant as its start, and its person and service", async () => {
    const given = {
      what: "Called the insurer",
      when: "2027-03-09T15:30:00Z",
      person: person("U-A1"),
      service: "SVC-04",
    };
    const made = await eventOf(await entered("event", given));
    expect(made).toMatchObject({ subject_id: person("U-A1"), service_code: "SVC-04", fields: {} });
    expect(made.starts_at.toISOString()).toBe("2027-03-09T15:30:00.000Z");
  });

  it("goes into a case with its part, and a decision is a decision there", async () => {
    const file = await entered("case", { what: "Water damage in the cellar", when: "2027-02-01" });
    expect(await row('knowledge."case"', "case_id", file)).toMatchObject({ state: "open", opened_on: "2027-02-01" });
    const plain = await entered("event", { what: "The plumber came", case: file });
    const chosen = await entered("decision", { what: "Take the second quote", case: file });
    const other = await entered("review", { what: "The pump failed again", case: file, case_part: "obstacle" });
    const parts = await Promise.all([plain, chosen, other].map(eventOf));
    expect(parts.map((e) => e.cases)).toEqual([
      [{ case: file, part: "timeline" }],
      [{ case: file, part: "decision" }],
      [{ case: file, part: "obstacle" }],
    ]);
  });

  it("without a day leaves the opening of a case empty", async () => {
    expect(await row('knowledge."case"', "case_id", await entered("case", { what: "Lost parcel" }))).toMatchObject({
      opened_on: null,
    });
  });

  it("is similar on the same day, and without a day to every one of its kind", async () => {
    const id = await entered("review", { what: "Checked the smoke alarms", when: "2026-11-02" });
    expect((await near("review", { what: "Alarms looked at", when: "2026-11-02" })).map((x) => x.id)).toContain(id);
    expect(await near("review", { what: "Checked the smoke alarms", when: "2026-11-03" })).not.toContainEqual(
      expect.objectContaining({ id }),
    );
    expect(await near("experience", { what: "Checked the smoke alarms", when: "2026-11-02" })).toEqual([]);
    expect(await near("review", { what: "Checked the smoke alarms" })).toContainEqual({
      ...{ kind: "event", id, title: { text: "Checked the smoke alarms" } },
      ...{ date: "2026-11-02", amount: null, evidence: "statement" },
    });
  });

  it("a case is compared by name with the open ones", async () => {
    const id = await entered("case", { what: "Roof repair 2027" });
    expect(await enter("case", { what: "roof  repair" })).toMatchObject(stale(id));
    await db.admin.query(
      `update knowledge."case" set state = 'closed', closed_on = '2027-03-01', result = 'reached', outcome = 'Done' where case_id = $1`,
      [id],
    );
    expect(await near("case", { what: "Roof repair" })).toEqual([]);
  });
});

describe("a deadline", () => {
  it("is an open item with everything that was given", async () => {
    const id = await entered("deadline", {
      ...{
        what: "Renew the library card",
        type: "compliance",
        due: "2027-05-01",
        remind_on: "2027-04-20",
        person: person("U-A1"),
      },
      ...{ amount: cad("12.5"), repeats: { every: 1, unit: "year", from: "due" } },
    });
    expect(await itemOf(id)).toMatchObject({
      ...{
        title: "Renew the library card",
        kind: "compliance",
        due_on: "2027-05-01",
        amount: "12.5000",
        currency: "CAD",
        state: "open",
      },
      ...{
        repeat_every: 1,
        repeat_unit: "year",
        repeat_anchor: "2027-05-01",
        subject_id: person("U-A1"),
        row_version: 1,
      },
    });
    const [first] = await versions(id);
    expect(first?.action).toBe("entered");
    // The statement belongs to this item, so a later health marker of the item reaches it.
    expect(await evidence(first?.evidence_id)).toMatchObject({ kind: "user_statement", written_for: id });
  });

  it("is refused for a repetition without a date, a reminder after it, and the type of Health", async () => {
    const repeats = { every: 1, unit: "year", from: "due" };
    expect(await enter("deadline", { what: "Sample", repeats })).toMatchObject(
      invalid(["fields", "repeats"], "due_needed"),
    );
    const late = { what: "Sample", due: "2027-04-01", remind_on: "2027-04-02" };
    expect(await enter("deadline", late)).toMatchObject(invalid(["fields", "remind_on"], "out_of_range"));
    expect(await enter("deadline", { what: "Sample", type: "health" })).toMatchObject(
      invalid(["fields", "type"], "use_health"),
    );
  });

  it("is not made twice", async () => {
    const id = await make({ title: "Return the modem" });
    expect(await enter("deadline", { what: "return the modem" })).toMatchObject(stale(id));
    expect(await enter("deadline", { what: "return the modem" }, { similar_seen: [id] })).toMatchObject({
      outcome: "committed",
    });
  });
});

describe("a stated fact", () => {
  const given: Record<string, [Row, string, string, Row]> = {
    expense: [
      {
        what: "Snow shovel",
        on: "2027-01-12",
        amount: cad("41.2"),
        tax: "5.36",
        paid_by: "Sample card",
        service: "SVC-07",
      },
      ...(["life.expense", "expense_id"] as const),
      {
        description: "Snow shovel",
        amount: 41.2,
        currency: "CAD",
        tax: 5.36,
        payer: "Sample card",
        purchased_on: "2027-01-12",
        evidence_status: "no_receipt",
        payment_status: "unverified",
      },
    ],
    points_balance: [
      {
        program: "Sample Rewards",
        holder: "Person A",
        balance: "12000",
        unit: "points",
        as_of: "2027-03-01",
        tier: "Gold",
        reference: "4K7",
      },
      ...(["life.reward_statement", "reward_statement_id"] as const),
      {
        program: "Sample Rewards",
        holder: "Person A",
        balance: 12000,
        unit: "points",
        as_of: "2027-03-01",
        tier: "Gold",
        member_mask: "4K7",
        expiries: [],
      },
    ],
    membership: [
      {
        issuer: "Sample Club",
        program: "Family",
        category: "warehouse",
        fee: cad("65"),
        how_to_cancel: "In the shop",
        reference: "88",
      },
      ...(["life.membership_plan", "membership_plan_id"] as const),
      {
        issuer: "Sample Club",
        program: "Family",
        category: "warehouse",
        fee: 65,
        currency: "CAD",
        how_to_cancel: "In the shop",
        account_mask: "88",
        unresolved: true,
      },
    ],
    contact: [
      {
        name: "Sample Neighbour",
        relation: "Neighbour",
        birthday: { month: 7, day: 4 },
        telephone: "555 0100",
        mail: "neighbour@example.com",
      },
      ...(["life.contact", "contact_id"] as const),
      {
        name: "Sample Neighbour",
        relation: "Neighbour",
        birth_month: 7,
        birth_day: 4,
        birth_year: null,
        keep_in_touch: false,
        phone: "555 0100",
        mail_address: "neighbour@example.com",
      },
    ],
    contract: [
      { counterparty: "Sample Telecom", what: "Internet", starts_on: "2026-01-01", rate: cad("80"), signed: "yes" },
      ...(["life.contract", "contract_id"] as const),
      {
        counterparty: "Sample Telecom",
        subject_matter: "Internet",
        starts_on: "2026-01-01",
        rate: 80,
        signed: "yes",
        document_missing: true,
      },
    ],
    invoice: [
      {
        counterparty: "Sample Client",
        number: "2027-04",
        issued_on: "2027-03-01",
        due_on: "2027-03-31",
        amount: cad("900"),
        tax: "117",
      },
      ...(["life.invoice", "invoice_id"] as const),
      {
        counterparty: "Sample Client",
        invoice_number: "2027-04",
        issued_on: "2027-03-01",
        due_on: "2027-03-31",
        amount: 900,
        tax: 117,
        payment_state: "unverified",
      },
    ],
    vehicle: [
      { make: "Sample", model: "Wagon", year: 2019, tag: "Blue one" },
      ...(["life.vehicle", "vehicle_id"] as const),
      { make: "Sample", model: "Wagon", model_year: 2019, tag: "Blue one", recall_status: "unverified" },
    ],
  };
  it.each(Object.entries(given))("%s stands as what the person said", async (kind, [fields, table, key, stored]) => {
    const answer = await enter(kind, fields);
    expect(answer).toMatchObject({
      outcome: "committed",
      data: { kind, row_version: 1, disposition: "created", differs: [], conflict: false },
    });
    const made = await row(table, key, answer.data.id);
    expect(made).toMatchObject({ ...stored, fact_state: "stated", support: {}, state: "entered", persons: [] });
    expect(await evidence(made.evidence_id)).toEqual({
      kind: "user_statement",
      stated_by: who("U-A1").account,
      written_for: answer.data.id,
    });
    expect((await versions(answer.data.id)).map((v) => [v.no, v.action])).toEqual([[1, "entered"]]);
    // The same again: it is found, and nothing is saved.
    const before = await count(table);
    expect(await enter(kind, fields)).toMatchObject(stale(answer.data.id));
    expect(await count(table)).toBe(before);
  });

  it("an odometer reading belongs to a vehicle, and says when it does not fit", async () => {
    const vehicle = await entered("vehicle", { make: "Sample", model: "Coupe" });
    const read = (km: string, on: string) => enter("odometer", { vehicle, km, on });
    expect((await read("50000", "2027-02-01")).data).toMatchObject({ conflict: false });
    expect((await read("49000", "2027-03-01")).data).toMatchObject({ conflict: true });
    expect(await read("51000", "2027-03-01")).toMatchObject({ outcome: "stale_version" });
    expect(await read("50100", "2027-03-11")).toMatchObject(invalid(["fields", "on"], "date_in_future"));
    expect(await enter("odometer", { vehicle: randomUUID(), km: "1", on: "2027-03-01" })).toEqual({
      outcome: "not_found",
    });
  });

  it("the purpose of a trip is the next version of the trip", async () => {
    const { trip_id } = await rows().make("life.trip", {
      destination: "Ottawa",
      starts_on: "2027-02-10",
      app_class: "Business",
    });
    const trip = trip_id as string;
    const answer = await enter("trip_purpose", { trip, purpose: "Visit to a client", class: "business_candidate" });
    expect(answer.data).toMatchObject({ kind: "trip_purpose", id: trip, row_version: 2 });
    expect(await row("life.trip", "trip_id", trip)).toMatchObject({
      purpose: "Visit to a client",
      verified_class: "business_candidate",
      app_class: "Business",
    });
    expect(await enter("trip_purpose", { trip, purpose: "Family", class: "commuting" })).toMatchObject(stale(trip));
  });

  const refused: [string, Row, (string | number)[], string][] = [
    ["expense", { what: "x", on: "2027-01-12", amount: cad("1.23456") }, ["amount", "amount"], "out_of_range"],
    ["expense", { what: "x", on: "2027-01-12", amount: cad("1"), tax: "-1" }, ["tax"], "out_of_range"],
    ["expense", { what: " ", on: "2027-01-12", amount: cad("1") }, ["what"], "missing"],
    ["event", { what: "x".repeat(301) }, ["what"], "out_of_range"],
    ["event", { what: "x", case_part: "fix" }, ["case_part"], "part_needs_case"],
    ["event", { what: "x", person: randomUUID() }, ["person"], "not_allowed"],
    ["vehicle", { make: "x", model: "y", tag: "x".repeat(41) }, ["tag"], "out_of_range"],
    ["contract", { counterparty: "x", starts_on: "2027-01-02", ends_on: "2027-01-01" }, ["ends_on"], "out_of_range"],
    ["contact", { name: "x", birthday: { month: 2, day: 30 } }, ["birthday"], "out_of_range"],
    ["contact", { name: "x", birthday: { month: 2, day: 29, year: 2027 } }, ["birthday"], "out_of_range"],
    [
      "points_balance",
      { program: "x", balance: "1", unit: "points", as_of: "2027-03-11" },
      ["as_of"],
      "date_in_future",
    ],
    [
      "points_balance",
      {
        program: "x",
        balance: "1",
        unit: "points",
        as_of: "2027-03-01",
        expiries: [{ amount: "1.00001", on: "2027-09-01" }],
      },
      ["expiries", 0, "amount"],
      "out_of_range",
    ],
  ];
  it.each(refused)("%s with %j is refused", async (kind, fields, path, reason) => {
    expect(await enter(kind, fields)).toMatchObject(invalid(["fields", ...path], reason));
  });

  it("points in another unit than the earlier statements of the program are refused", async () => {
    await entered("points_balance", { program: "Sample Miles", balance: "500", unit: "miles", as_of: "2027-01-01" });
    expect(
      await enter("points_balance", { program: "sample miles", balance: "500", unit: "nights", as_of: "2027-02-01" }),
    ).toMatchObject(invalid(["fields", "unit"], "program_unit_differs"));
    // Another date is the next statement and no similar record.
    expect(
      await near("points_balance", { program: "Sample Miles", balance: "600", unit: "miles", as_of: "2027-02-01" }),
    ).toEqual([]);
  });

  it("exactly the same key a second time is refused in words, also when the record was seen", async () => {
    const fields = { counterparty: "Sample Gym", what: "Year plan", starts_on: "2027-01-01" };
    const id = await entered("contract", fields);
    const before = await count("source.evidence");
    expect(await enter("contract", fields, { similar_seen: [id] })).toMatchObject(
      invalid(["fields", "counterparty"], "held_already"),
    );
    expect(await count("source.evidence")).toBe(before);
  });

  it("an expense is similar within three days with the same amount and currency", async () => {
    const id = await entered("expense", { what: "Fuel", on: "2027-02-10", amount: cad("71.35") });
    const like = async (on: string, amount: Row) =>
      (await near("expense", { what: "Gas station", on, amount })).map((x) => x.id);
    expect(await like("2027-02-13", cad("71.35"))).toEqual([id]);
    expect(await like("2027-02-14", cad("71.35"))).toEqual([]);
    expect(await like("2027-02-10", cad("71.36"))).toEqual([]);
    expect(await like("2027-02-10", { amount: "71.35", currency: "USD" })).toEqual([]);
  });
});

describe("the dates of a fact", () => {
  it("points, a birthday, keeping in touch, a renewal and the end of a contract are open items of their record", async () => {
    const points = await entered("points_balance", {
      ...{ program: "Date Rewards", balance: "900", unit: "points", as_of: "2027-03-01" },
      expiries: [
        { amount: "400", on: "2027-09-30" },
        { amount: "100", on: "2027-03-01" },
        { amount: "500", on: "2027-12-31" },
      ],
    });
    expect(await dates(points)).toMatchObject([
      { title: "Date Rewards", kind: "points", due: "2027-09-30", state: "open", reminds: ["2027-07-02"] },
      { title: "Date Rewards", kind: "points", due: "2027-12-31", state: "open", reminds: ["2027-10-02"] },
    ]);
    const friend = await entered("contact", {
      name: "Dated Friend",
      birthday: { month: 4, day: 2, year: 1980 },
      keep_in_touch: true,
    });
    expect(await dates(friend)).toMatchObject([
      { title: "Dated Friend", kind: "birthday", due: "2027-04-02", reminds: ["2027-03-26"] },
      { title: "Dated Friend", kind: "contact", due: "2027-06-08", reminds: ["2027-06-08"] },
    ]);
    const answer = await enter("membership", {
      issuer: "Dated Club",
      program: "Plus",
      fee: cad("60"),
      renews_on: "2027-06-01",
      expires_on: "2027-06-01",
    });
    expect(answer.data.dates).toEqual([{ id: expect.any(String), type: "bill", due: "2027-06-01", made: true }]);
    expect(await dates(answer.data.id)).toMatchObject([
      {
        title: "Plus",
        kind: "bill",
        due: "2027-06-01",
        amount: 60,
        currency: "CAD",
        reminds: ["2027-05-02", "2027-05-25"],
      },
    ]);
    const ends = await entered("membership", { issuer: "Other Club", program: "Trial", expires_on: "2027-08-01" });
    expect(await dates(ends)).toMatchObject([{ kind: "contract", due: "2027-08-01", reminds: ["2027-06-02"] }]);
  });

  it.each([
    ["90 days in writing", 120],
    ["3 months", 123],
    ["两个月", 60], // a period that cannot be read counts as none
    ["2 weeks", 60],
    [undefined, 60],
  ])("a contract with the notice period %s reminds %i days before its end", async (notice_period, lead) => {
    const fields = {
      counterparty: `Sample ${notice_period}`,
      what: "Lease",
      ends_on: "2027-12-31",
      ...(notice_period && { notice_period }),
    };
    const [made] = await dates(await entered("contract", fields));
    expect(
      (Date.parse("2027-12-31") - Date.parse(String((made?.reminds as string[] | undefined)?.[0]))) / 86_400_000,
    ).toBe(lead);
    expect(made).toMatchObject({ title: `Sample ${notice_period}, Lease`, kind: "contract" });
  });

  it("a day whose reminder would lie behind is reminded of today, and a day that has passed gives nothing", async () => {
    expect(await dates(await entered("contract", { counterparty: "Soon over", ends_on: "2027-03-20" }))).toMatchObject([
      { reminds: ["2027-03-10"] },
    ]);
    expect(await dates(await entered("contract", { counterparty: "Long over", ends_on: "2027-03-09" }))).toEqual([]);
  });

  it("an open item for the same thing on the same day is not made twice, and the answer names it", async () => {
    const mail = await make({ title: "Sample Magazine yearly", kind: "bill", due_on: "2027-07-07" });
    await make({ title: "Sample Magazine reading", kind: "appointment", due_on: "2027-07-07" });
    const answer = await enter("membership", {
      issuer: "Sample Press",
      program: "Sample Magazine",
      renews_on: "2027-07-07",
    });
    expect(answer.data.dates).toEqual([{ id: mail, type: "bill", due: "2027-07-07", made: false }]);
    expect(await dates(answer.data.id)).toEqual([]);
  });

  it("another record with a like name keeps a date of its own, and a later statement of one program does not", async () => {
    const first = await entered("contract", { counterparty: "Parking Lot One", ends_on: "2027-09-30" });
    const second = await entered("contract", { counterparty: "Parking Lot Two", ends_on: "2027-09-30" });
    expect([(await dates(first)).length, (await dates(second)).length]).toEqual([1, 1]);
    const points = { program: "Sample Miles", unit: "miles", expiries: [{ amount: "60", on: "2028-01-31" }] };
    const older = await entered("points_balance", { ...points, balance: "100", as_of: "2027-02-01" });
    const newer = await entered("points_balance", { ...points, balance: "150", as_of: "2027-03-01" });
    expect([(await dates(older)).length, (await dates(newer)).length]).toEqual([1, 0]);
  });
});

describe("a link", () => {
  it("adds the statement to the record as its next version and changes no value there", async () => {
    const id = await entered("expense", { what: "Desk", on: "2027-02-20", amount: cad("300") });
    const said = { what: "Standing desk", on: "2027-02-21", amount: cad("300"), paid_by: "Joint card" };
    const before = await count("life.expense");
    const answer = await enter("expense", said, { similar_seen: [id], link_to: id });
    expect(answer.data).toMatchObject({
      kind: "expense",
      id,
      row_version: 2,
      disposition: "linked",
      differs: ["what", "on", "paid_by"],
    });
    expect(await count("life.expense")).toBe(before);
    expect(await row("life.expense", "expense_id", id)).toMatchObject({
      description: "Desk",
      purchased_on: "2027-02-20",
      payer: null,
      row_version: 2,
    });
    const [, linked] = await versions(id);
    expect(linked).toMatchObject({ action: "linked", fields: { description: "Desk", said } });
    expect(await evidence(linked?.evidence_id)).toMatchObject({ kind: "user_statement", written_for: id });
  });

  it("works for an event and an open item too", async () => {
    const event = await entered("event", { what: "The boiler was serviced", when: "2027-01-20" });
    const said = { what: "Boiler service", when: "2027-01-20", note: "Filter changed" };
    const similar_seen = (await near("event", said)).map((x) => x.id);
    expect((await enter("event", said, { similar_seen, link_to: event })).data).toMatchObject({
      id: event,
      row_version: 2,
      disposition: "linked",
      differs: ["what", "note"],
    });
    expect(await eventOf(event)).toMatchObject({
      title: "The boiler was serviced",
      fields: { said },
      roles: ["support", "support"],
    });
    const item = await make({ title: "Return the rented projector", due_on: "2027-05-05" });
    const answer = await enter(
      "deadline",
      { what: "Return the rented projector", due: "2027-05-06" },
      { similar_seen: [item], link_to: item },
    );
    expect(answer.data).toMatchObject({ kind: "deadline", id: item, row_version: 2, differs: ["due"] });
    expect(await itemOf(item)).toMatchObject({ due_on: "2027-05-05", state: "open" });
    expect((await versions(item)).map((v) => v.action)).toEqual(["entered", "linked"]);
  });

  it("goes only to a record that was similar", async () => {
    const id = await entered("expense", { what: "Lamp", on: "2027-02-25", amount: cad("30") });
    const far = { what: "Lamp", on: "2027-02-25", amount: cad("31") };
    expect(await enter("expense", far, { similar_seen: [id], link_to: id })).toMatchObject(
      invalid(["link_to"], "not_allowed"),
    );
  });
});

describe("the health of a person", () => {
  const about = () => ({ concerns_health_of: person("S-A3") });
  const marked = () => [person("S-A3")];

  it("marks the entry, its statement, its versions and its dates, and needs both rights", async () => {
    const fields = { counterparty: "Sample Clinic Plan", ends_on: "2027-10-01" };
    expect(await enter("contract", fields, about(), { as: "other" })).toEqual({ outcome: "denied" });
    const id = await entered("contract", fields, about());
    expect(await row("life.contract", "contract_id", id)).toMatchObject({ persons: marked() });
    expect((await versions(id)).map((v) => v.persons)).toEqual([marked()]);
    const [made] = await dates(id);
    expect(await itemOf(made?.id as string)).toMatchObject({ persons: marked(), domain: "health" });
    // Who has no right to it learns nothing of it.
    expect(await near("contract", fields, {}, { as: "other" })).toEqual([]);
    expect(await near("contract", fields, about())).toMatchObject([
      { id, title: { neutral_key: "title.health_follow_up" }, amount: null },
    ]);
  });

  it("comes from the case that was chosen, for an event, an expense and an open item", async () => {
    const file = await entered("case", { what: "Sample treatment" }, about());
    expect(await eventOf(file)).toMatchObject({ persons: marked(), domain: "health" });
    const visit = await entered("event", { what: "Sample visit", case: file });
    expect(await eventOf(visit)).toMatchObject({ persons: marked(), cases: [{ case: file }] });
    const cost = await entered("expense", { what: "Sample pharmacy", on: "2027-03-02", amount: cad("20"), case: file });
    expect(await row("life.expense", "expense_id", cost)).toMatchObject({ persons: marked(), case_id: file });
    expect(await itemOf(await entered("deadline", { what: "Sample follow-up", case: file }))).toMatchObject({
      persons: marked(),
      case_id: file,
    });
    expect(await enter("event", { what: "x", case: file }, { concerns_health_of: person("U-A1") })).toMatchObject(
      invalid(["fields", "case"], "two_persons"),
    );
    expect(await enter("event", { what: "x", case: file }, {}, { as: "other" })).toEqual({ outcome: "not_found" });
  });

  it("is asked for with the service Health, and the person of the entry answers it", async () => {
    expect(await enter("expense", { what: "x", on: "2027-03-02", amount: cad("7"), service: "SVC-05" })).toMatchObject(
      invalid(["fields", "service"], "person_needed"),
    );
    const id = await entered("event", { what: "Sample checkup", service: "SVC-05", person: person("S-A3") });
    expect(await eventOf(id)).toMatchObject({ persons: marked() });
  });

  it("marks the record that a statement is linked to, before its words stand there", async () => {
    const id = await entered("expense", { what: "Sample chair", on: "2027-02-27", amount: cad("410") });
    const answer = await enter(
      "expense",
      { what: "Chair for the back", on: "2027-02-27", amount: cad("410") },
      { ...about(), similar_seen: [id], link_to: id },
    );
    expect(answer.data).toMatchObject({ disposition: "linked" });
    expect(await row("life.expense", "expense_id", id)).toMatchObject({ persons: marked() });
    expect((await versions(id)).map((v) => v.persons)).toEqual([marked(), marked()]);
  });
});

describe("a repeated save", () => {
  it("gives the first answer and writes nothing", async () => {
    const key = randomUUID();
    const fields = { name: "Ottoline Quartz", birthday: { month: 5, day: 5 } };
    const first = await enter("contact", fields, {}, { key });
    expect(first.outcome).toBe("committed");
    const before = await count("life.contact");
    expect((await enter("contact", fields, {}, { key })).data).toEqual(first.data);
    expect(await count("life.contact")).toBe(before);
    expect(await enter("contact", { ...fields, name: "Another" }, {}, { key })).toEqual({ outcome: "conflict_key" });
  });
});

describe("the records that a field can name", () => {
  it("are listed open first, then the newest, and found by a word of their title", async () => {
    const old = await entered("contract", {
      counterparty: "Choice Alpha",
      starts_on: "2025-01-01",
      ends_on: "2026-01-01",
    });
    const one = await entered("contract", { counterparty: "Choice Beta", starts_on: "2026-05-01" });
    const two = await entered("contract", { counterparty: "Choice Gamma", starts_on: "2026-07-01" });
    const found = await choices("contract", "choice");
    expect(found).toMatchObject({ more: false });
    expect(found.choices).toEqual([
      {
        kind: "contract",
        id: two,
        title: { text: "Choice Gamma" },
        state: "open",
        date: "2026-07-01",
        about_health: false,
      },
      {
        kind: "contract",
        id: one,
        title: { text: "Choice Beta" },
        state: "open",
        date: "2026-05-01",
        about_health: false,
      },
      {
        kind: "contract",
        id: old,
        title: { text: "Choice Alpha" },
        state: "closed",
        date: "2025-01-01",
        about_health: false,
      },
    ]);
    const car = await entered("vehicle", { make: "Choice", model: "Van", year: 2020, tag: "Camper" });
    expect((await choices("vehicle", "camper")).choices).toMatchObject([{ id: car, date: null, state: "open" }]);
    expect((await choices("trip")).choices.length).toBeGreaterThan(0);
  });

  it("leave out what was withdrawn and what the caller may not read, without a word", async () => {
    const file = await entered("case", { what: "Choice of a doctor" }, { concerns_health_of: person("S-A3") });
    expect((await choices("case")).choices).toContainEqual(expect.objectContaining({ id: file, about_health: true }));
    expect((await choices("case", undefined, { as: "other" })).choices.map((c) => c.id)).not.toContain(file);
    expect((await choices("case", undefined, { as: "U-B1" })).choices).toEqual([]);
  });
});
