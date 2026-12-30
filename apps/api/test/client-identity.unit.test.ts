// Step F-04, who asks and who receives the answer (API contract 06, "The page that allows a client").
import { loadFixtures } from "@aidar/fixtures";
import { describe, expect, it } from "vitest";
import {
  carriesOver,
  identityOf,
  isDocumentAddress,
  isRedirectAddress,
  parseDocument,
  receiverOf,
} from "../src/client-identity.ts";

type Allow = {
  client_identity: {
    id: string;
    identified_by: "registered" | "metadata_document" | "self_registered";
    receiving_host: string;
    expected: {
      name_checked: boolean;
      address_checked: boolean;
      only_this_device: boolean;
      mark: string;
      may_carry_over: boolean;
    };
  }[];
  receiving_addresses: {
    id: string;
    address: string;
    stands_in_the_list_of_the_client: boolean;
    request_opened: boolean;
  }[];
};
const fixture = loadFixtures().get("FX-CLIENT-ALLOW") as unknown as Allow;

describe("the redirect address of an AI client", () => {
  it.each([
    "https://client.test/callback",
    "https://localhost/callback",
    "http://localhost/callback",
    "http://localhost:8123/callback",
    "http://127.0.0.1:33418/",
    "http://[::1]:9000/callback",
  ])("may be %s", (address) => {
    expect(isRedirectAddress(address)).toBe(true);
  });
  it.each([
    "http://client.test/callback",
    "http://localhost.client.test/callback",
    "http://localhost./callback",
    "http://app.localhost/callback",
    "http://127.0.0.2/callback",
    "http://0.0.0.0/callback",
    "http://user@localhost/callback",
    "http://@localhost/callback",
    "http://localhost@client.test/callback",
    "https://user:word@client.test/callback",
    "https://client.test/callback#part",
    "https://client.test/callback#",
    "https:\\\\client.test\\callback",
    "https:client.test/callback",
    " https://client.test/callback",
    "https://client.test/call\nback",
    `https://client.test/${"x".repeat(500)}`,
    "app://callback",
    "javascript:alert(1)",
    "/callback",
    "",
    7,
  ])("may not be %s", (address) => {
    expect(isRedirectAddress(address)).toBe(false);
  });
  it.each(fixture.receiving_addresses.filter((one) => one.stands_in_the_list_of_the_client))(
    "of $id is accepted as the fixture says",
    ({ address, request_opened }) => {
      expect(isRedirectAddress(address)).toBe(request_opened);
    },
  );
});

describe("the place that receives the answer", () => {
  it.each([
    "http://localhost:8123/callback",
    "https://localhost/callback",
    "https://LOCALHOST/callback",
    "https://localhost./callback",
    "https://app.localhost/callback",
    "https://a.b.localhost.:8443/callback",
    "https://127.0.0.1/callback",
    "https://127.8.9.1/callback",
    "https://127.1/callback",
    "https://2130706433/callback",
    "https://0x7f.0.0.1/callback",
    "https://127.0.0.1./callback",
    "https://0.0.0.0/callback",
    "https://0.1.2.3/callback",
    "https://[::1]/callback",
    "https://[::]/callback",
    "https://[0:0:0:0:0:0:0:1]/callback",
    "https://[::ffff:127.0.0.1]/callback",
    "https://[::ffff:7f00:2]/callback",
    "https://[::ffff:0.0.0.0]/callback",
    "https://[::127.0.0.1]/callback",
  ])("is this device for %s", (address) => {
    expect(receiverOf(address).only_this_device).toBe(true);
  });
  it.each([
    "https://client.test/callback",
    "https://localhost.client.test/callback",
    "https://notlocalhost/callback",
    "https://127.0.0.1.client.test/callback",
    "https://128.0.0.1/callback",
    "https://[::ffff:128.0.0.1]/callback",
    "https://[2001:db8::1]/callback",
  ])("is another place for %s", (address) => {
    expect(receiverOf(address).only_this_device).toBe(false);
  });
  it("is shown with its port, in lower case and in the form that the browser opens", () => {
    expect(receiverOf("http://LocalHost:8123/callback").host).toBe("localhost:8123");
    expect(receiverOf("https://Client.test:443/callback").host).toBe("client.test");
    expect(receiverOf("https://cli\u0435nt.test/callback").host).toMatch(/^xn--clint-\w+\.test$/);
  });
});

describe("the mark of a client", () => {
  it.each(fixture.client_identity)("of $id says what was checked", ({ identified_by, receiving_host, expected }) => {
    const { only_this_device } = receiverOf(`https://${receiving_host}/callback`);
    expect({
      ...identityOf(identified_by, only_this_device),
      only_this_device,
      may_carry_over: carriesOver(identified_by, only_this_device),
    }).toEqual({ identified_by, ...expected });
  });
});

describe("the address of a metadata document", () => {
  const isOne = (address: string) => isDocumentAddress(address, "https://aidar.test");
  it.each(["https://assistant.example.com/client.json", "https://assistant.example.com/a/b?version=1"])(
    "may be %s",
    (address) => {
      expect(isOne(address)).toBe(true);
    },
  );
  it.each([
    ["no path", "https://assistant.example.com/"],
    ["no path at all", "https://assistant.example.com"],
    ["http", "http://assistant.example.com/client.json"],
    ["another port", "https://assistant.example.com:8443/client.json"],
    ["an IPv4 address", "https://192.0.2.7/client.json"],
    ["an IPv4 address as one number", "https://3221225991/client.json"],
    ["an IPv6 address", "https://[2001:db8::1]/client.json"],
    ["the host of Aidar", "https://aidar.test/client.json"],
    ["the host of Aidar with a final dot", "https://aidar.test./client.json"],
    ["the host of Aidar in capitals", "https://AIDAR.test/client.json"],
    ["this device", "https://localhost/client.json"],
    ["a name on this device", "https://app.localhost/client.json"],
    ["a name without a domain", "https://intranet/client.json"],
    ["a user part", "https://user:@assistant.example.com/client.json"],
    ["a fragment", "https://assistant.example.com/client.json#x"],
    ["a path with steps back", "https://assistant.example.com/a/../client.json"],
    ["more than 500 characters", `https://assistant.example.com/${"x".repeat(500)}`],
    ["no address", "sim-client"],
  ])("may not have %s", (_name, address) => {
    expect(isOne(address)).toBe(false);
  });
});

describe("a metadata document", () => {
  const ID = "https://assistant-a.example.com/client.json";
  const GOOD = "https://assistant-a.example.com/callback";
  const parse = (change: object) =>
    parseDocument(JSON.stringify({ client_id: ID, client_name: "Assistant A", redirect_uris: [GOOD], ...change }), ID);

  it("gives the name, the address and the places that may receive an answer", () => {
    expect(parse({ logo_uri: "https://assistant-a.example.com/logo.png" })).toEqual({
      id: ID,
      name: "Assistant A",
      address: ID,
      identifiedBy: "metadata_document",
      redirectUris: [GOOD],
    });
  });
  it("is not refused for one bad place in its list. That place can never be used", () => {
    const list = ["assistanta://callback", GOOD, "http://assistant-a.example.com/callback", 7, null];
    expect(parse({ redirect_uris: list })?.redirectUris).toEqual([GOOD]);
  });
  it.each([
    ["another client_id", { client_id: `${ID}?x` }],
    ["no client_id", { client_id: undefined }],
    ["no name", { client_name: undefined }],
    ["a name of invisible characters", { client_name: "\u202e\u200b \u0007" }],
    ["no list of places", { redirect_uris: undefined }],
    ["one place that is no list", { redirect_uris: GOOD }],
  ])("with %s is refused", (_name, change) => {
    expect(parse(change)).toBeNull();
  });
  it.each(["", "null", "[]", "7", "{", "<html>"])("that reads %j is refused", (text) => {
    expect(parseDocument(text, ID)).toBeNull();
  });
  it("has a name of plain text: no control or direction character, one line, 80 characters", () => {
    expect(parse({ client_name: "  Assist\u202eant\u0000\nA\u2066  B\u200f " })?.name).toBe("Assistant A B");
    expect([...(parse({ client_name: "\u{1f600}".repeat(100) })?.name ?? "")]).toHaveLength(80);
  });
  it("has an address of at most 80 characters that is only shortened behind its domain", () => {
    const shown = (id: string) =>
      parseDocument(JSON.stringify({ client_id: id, client_name: "A", redirect_uris: [GOOD] }), id)?.address ?? "";
    const long = `${ID}/${"x".repeat(100)}`;
    expect([shown(long).length, long.startsWith(shown(long).slice(0, -1))]).toEqual([80, true]);
    // The longest domain that is accepted still stands there as a whole.
    const host = `${"a".repeat(30)}.${"b".repeat(28)}.other.test`;
    expect(host).toHaveLength(70);
    expect(isDocumentAddress(`https://${host}/${"x".repeat(100)}`, "https://aidar.test")).toBe(true);
    expect(shown(`https://${host}/${"x".repeat(100)}`)).toBe(`https://${host}/…`);
  });
  it("is refused when its domain is too long to be shown as a whole", () => {
    // Cut at the end, this one would read as a page of assistant.example.com.
    const host = `assistant.example.com.sign-in.oauth.client-metadata.secure-verification.other-owner.test`;
    expect(isDocumentAddress(`https://${host}/client.json`, "https://aidar.test")).toBe(false);
  });
});
