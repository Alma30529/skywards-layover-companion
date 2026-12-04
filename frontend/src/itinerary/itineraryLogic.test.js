import { test } from "node:test";
import assert from "node:assert";
import { seedActivities } from "./seedActivities.js";
import {
  getActivityTime,
  filterByCategory,
  filterByUsableTime,
  sortByCabin,
  getActivityList,
  hasNoMatch,
  getTimeUsed,
  getTimeLeft,
  canAdd,
  addActivity,
  removeActivity,
  rebuildItinerary,
  buildMapUrl,
  buildMapLink,
  parseFlightTime,
  getBackAtGateTime,
  formatTime,
} from "./itineraryLogic.js";

function getActivity(name) {
  return seedActivities.find((activity) => activity.name === name);
}

function getNames(list) {
  return list.map((activity) => activity.name);
}

const cultureAndFood = filterByCategory(seedActivities, ["culture", "food"]);

// activity time (FR3.2)

test("TC-001 activity time includes travel to and from DXB", () => {
  assert.strictEqual(getActivityTime(getActivity("Karama Street Food Crawl")), 170);
});

test("TC-002 airside activity has no travel time added", () => {
  assert.strictEqual(getActivityTime(getActivity("Airside Duty Free Browse")), 45);
});

// fitting the usable time (FR3.2)

test("TC-003 activity that fits the time exactly is included", () => {
  const result = filterByUsableTime([getActivity("Karama Street Food Crawl")], 170);
  assert.deepStrictEqual(getNames(result), ["Karama Street Food Crawl"]);
});

test("TC-004 activity that is one minute too long is left out", () => {
  const result = filterByUsableTime([getActivity("Karama Street Food Crawl")], 169);
  assert.deepStrictEqual(getNames(result), []);
});

// cabin ordering (FR3.3)

test("TC-005 economy is ordered by price, lowest first", () => {
  const result = sortByCabin(cultureAndFood, "Economy");
  assert.deepStrictEqual(getNames(result), [
    "Airport Art and Heritage Walk",
    "Dubai Museum at Al Fahidi Fort",
    "Jumeirah Mosque Guided Visit",
    "Deira Shawarma and Karak Walk",
    "Airside Arabic Mezze Tasting",
    "Emirati Breakfast at Al Fahidi",
    "Al Fahidi Heritage Tour",
    "Karama Street Food Crawl",
    "Old Dubai Souks Walk",
    "Creek Dhow Dinner Cruise",
    "Lounge Gourmet Brunch",
    "Private Burj Khalifa Sky Experience",
  ]);
});

test("TC-006 business shows premium and lounge options first, then the rest by price", () => {
  const result = sortByCabin(cultureAndFood, "Business");
  assert.deepStrictEqual(getNames(result), [
    "Lounge Gourmet Brunch",
    "Private Burj Khalifa Sky Experience",
    "Airport Art and Heritage Walk",
    "Dubai Museum at Al Fahidi Fort",
    "Jumeirah Mosque Guided Visit",
    "Deira Shawarma and Karak Walk",
    "Airside Arabic Mezze Tasting",
    "Emirati Breakfast at Al Fahidi",
    "Al Fahidi Heritage Tour",
    "Karama Street Food Crawl",
    "Old Dubai Souks Walk",
    "Creek Dhow Dinner Cruise",
  ]);
});

test("TC-007 first class is ordered the same as business", () => {
  const first = sortByCabin(cultureAndFood, "First");
  const business = sortByCabin(cultureAndFood, "Business");
  assert.deepStrictEqual(getNames(first), getNames(business));
});

// activity list (FR3.2 and FR3.3 together)

test("TC-008 airport-only layover shows only airside activities that fit, cheapest first", () => {
  const result = getActivityList(seedActivities, ["culture", "relaxation"], 80, "Economy");
  assert.deepStrictEqual(getNames(result), [
    "Airport Art and Heritage Walk",
    "Spa and Shower Suite",
    "Airport Spa Massage",
  ]);
});

test("TC-009 business with exactly 120 minutes shows the lounge first", () => {
  const result = getActivityList(seedActivities, ["culture", "relaxation"], 120, "Business");
  assert.deepStrictEqual(getNames(result), [
    "Premium Lounge Access",
    "Airport Art and Heritage Walk",
    "Spa and Shower Suite",
    "Airport Spa Massage",
  ]);
});

// no match (FR3.6)

test("TC-010 no match when nothing in the list fits the time", () => {
  const result = getActivityList([getActivity("Old Dubai Souks Walk")], ["culture"], 100, "Economy");
  assert.strictEqual(hasNoMatch(result), true);
});

test("TC-011 a list with activities is not a no match", () => {
  const result = getActivityList(seedActivities, ["food"], 320, "Economy");
  assert.strictEqual(hasNoMatch(result), false);
});

// building the itinerary (FR3.4)

test("TC-012 adding an activity that fits adds it", () => {
  const itinerary = addActivity([], getActivity("Karama Street Food Crawl"), 320);
  assert.deepStrictEqual(getNames(itinerary), ["Karama Street Food Crawl"]);
});

test("TC-013 running total adds up the activities", () => {
  let itinerary = [];
  itinerary = addActivity(itinerary, getActivity("Karama Street Food Crawl"), 320);
  itinerary = addActivity(itinerary, getActivity("Airport Art and Heritage Walk"), 320);
  assert.strictEqual(getTimeUsed(itinerary), 215);
  assert.strictEqual(getTimeLeft(itinerary, 320), 105);
});

test("TC-014 activity that no longer fits cannot be added", () => {
  const itinerary = addActivity([], getActivity("Karama Street Food Crawl"), 320);
  const souks = getActivity("Old Dubai Souks Walk");
  assert.strictEqual(canAdd(itinerary, souks, 320), false);
  assert.deepStrictEqual(getNames(addActivity(itinerary, souks, 320)), ["Karama Street Food Crawl"]);
});

test("TC-015 activity that fills the time exactly can be added", () => {
  let itinerary = addActivity([], getActivity("Dubai Museum at Al Fahidi Fort"), 340);
  const burj = getActivity("Private Burj Khalifa Sky Experience");
  assert.strictEqual(canAdd(itinerary, burj, 340), true);
  itinerary = addActivity(itinerary, burj, 340);
  assert.strictEqual(getTimeLeft(itinerary, 340), 0);
});

test("TC-016 nothing can be added when no time is left", () => {
  let itinerary = addActivity([], getActivity("Dubai Museum at Al Fahidi Fort"), 340);
  itinerary = addActivity(itinerary, getActivity("Private Burj Khalifa Sky Experience"), 340);
  assert.strictEqual(canAdd(itinerary, getActivity("Airport Art and Heritage Walk"), 340), false);
});

test("TC-017 same activity cannot be added twice", () => {
  let itinerary = addActivity([], getActivity("Karama Street Food Crawl"), 320);
  itinerary = addActivity(itinerary, getActivity("Karama Street Food Crawl"), 320);
  assert.deepStrictEqual(getNames(itinerary), ["Karama Street Food Crawl"]);
});

test("TC-018 total time never goes over usable time", () => {
  let itinerary = [];
  const list = getActivityList(seedActivities, ["culture", "food", "shopping", "relaxation"], 320, "Economy");
  for (const activity of list) {
    itinerary = addActivity(itinerary, activity, 320);
  }
  assert.ok(getTimeUsed(itinerary) <= 320);
});

test("TC-019 removing an activity gives the time back", () => {
  let itinerary = [];
  itinerary = addActivity(itinerary, getActivity("Karama Street Food Crawl"), 320);
  itinerary = addActivity(itinerary, getActivity("Airport Art and Heritage Walk"), 320);
  itinerary = removeActivity(itinerary, getActivity("Karama Street Food Crawl"));
  assert.deepStrictEqual(getNames(itinerary), ["Airport Art and Heritage Walk"]);
  assert.strictEqual(getTimeUsed(itinerary), 45);
});

// be back at gate (FR2.5)

test("TC-020 be back at gate is 90 minutes before departure (EK412 at 13:45)", () => {
  const departure = parseFlightTime("2026-12-01 13:45");
  assert.strictEqual(formatTime(getBackAtGateTime(departure)), "12:15");
});

test("TC-021 gate time under 10 is shown with a leading zero (EK070 at 10:15)", () => {
  const departure = parseFlightTime("2026-12-01 10:15");
  assert.strictEqual(formatTime(getBackAtGateTime(departure)), "08:45");
});

test("TC-022 gate time works when departure is just after midnight", () => {
  const result = getBackAtGateTime(parseFlightTime("2026-12-01 00:30"));
  assert.strictEqual(formatTime(result), "23:00");
  assert.strictEqual(result.getUTCDate(), 30);
});

// keeping the itinerary after a refresh (NFR3)

test("TC-023 a saved itinerary is rebuilt in the saved order", () => {
  const result = rebuildItinerary([7, 6], seedActivities, 320);
  assert.deepStrictEqual(getNames(result), ["Karama Street Food Crawl", "Airport Art and Heritage Walk"]);
});

test("TC-024 a saved activity that no longer fits is skipped", () => {
  const result = rebuildItinerary([7, 1], seedActivities, 200);
  assert.deepStrictEqual(getNames(result), ["Karama Street Food Crawl"]);
});

test("TC-025 unknown and repeated saved ids are ignored", () => {
  const result = rebuildItinerary([7, 7, 999], seedActivities, 320);
  assert.deepStrictEqual(getNames(result), ["Karama Street Food Crawl"]);
});

test("TC-026 nothing saved gives an empty itinerary", () => {
  assert.deepStrictEqual(rebuildItinerary(undefined, seedActivities, 320), []);
});

// map of the stops (FR3.5)

function getMapParts(itinerary) {
  const url = new URL(buildMapUrl(itinerary, "TESTKEY"));
  return { path: url.pathname, params: url.searchParams };
}

test("TC-027 one landside stop shows the route from the airport to it", () => {
  const karama = getActivity("Karama Street Food Crawl");
  const map = getMapParts([karama]);
  assert.strictEqual(map.path, "/maps/embed/v1/directions");
  assert.strictEqual(map.params.get("origin"), "Dubai International Airport");
  assert.strictEqual(map.params.get("destination"), karama.latitude + "," + karama.longitude);
  assert.strictEqual(map.params.get("waypoints"), null);
});

test("TC-028 several landside stops are shown in the order they were added", () => {
  const karama = getActivity("Karama Street Food Crawl");
  const souks = getActivity("Old Dubai Souks Walk");
  const map = getMapParts([karama, souks]);
  assert.strictEqual(map.params.get("destination"), souks.latitude + "," + souks.longitude);
  assert.strictEqual(map.params.get("waypoints"), karama.latitude + "," + karama.longitude);
});

test("TC-029 airside activities are shown at the airport, not as separate stops", () => {
  const karama = getActivity("Karama Street Food Crawl");
  const map = getMapParts([getActivity("Airport Art and Heritage Walk"), karama]);
  assert.strictEqual(map.params.get("destination"), karama.latitude + "," + karama.longitude);
  assert.strictEqual(map.params.get("waypoints"), null);
});

test("TC-030 only airside activities show the airport", () => {
  const map = getMapParts([getActivity("Airside Duty Free Browse")]);
  assert.strictEqual(map.path, "/maps/embed/v1/place");
  assert.strictEqual(map.params.get("q"), "Dubai International Airport");
});

test("TC-031 no activities gives no map", () => {
  assert.strictEqual(buildMapUrl([], "TESTKEY"), "");
});

// map without a key (the plain Google Maps embed)

test("TC-032 without a key one landside stop shows the route from the airport", () => {
  const karama = getActivity("Karama Street Food Crawl");
  const url = new URL(buildMapUrl([karama], ""));
  assert.strictEqual(url.hostname, "maps.google.com");
  assert.strictEqual(url.searchParams.get("output"), "embed");
  assert.strictEqual(url.searchParams.get("saddr"), "Dubai International Airport");
  assert.strictEqual(url.searchParams.get("daddr"), karama.latitude + "," + karama.longitude);
  assert.strictEqual(url.searchParams.get("key"), null);
});

test("TC-033 without a key several stops are shown in the order they were added", () => {
  const karama = getActivity("Karama Street Food Crawl");
  const souks = getActivity("Old Dubai Souks Walk");
  const url = new URL(buildMapUrl([karama, souks], ""));
  const expected = karama.latitude + "," + karama.longitude + " to:" + souks.latitude + "," + souks.longitude;
  assert.strictEqual(url.searchParams.get("daddr"), expected);
});

test("TC-034 without a key only airside activities show the airport", () => {
  const url = new URL(buildMapUrl([getActivity("Airside Duty Free Browse")], ""));
  assert.strictEqual(url.searchParams.get("q"), "Dubai International Airport");
});

test("TC-035 the Open in Google Maps link lists every landside stop", () => {
  const karama = getActivity("Karama Street Food Crawl");
  const souks = getActivity("Old Dubai Souks Walk");
  const url = new URL(buildMapLink([karama, souks]));
  assert.strictEqual(url.searchParams.get("origin"), "Dubai International Airport");
  assert.strictEqual(url.searchParams.get("destination"), souks.latitude + "," + souks.longitude);
  assert.strictEqual(url.searchParams.get("waypoints"), karama.latitude + "," + karama.longitude);
});

test("TC-036 no activities gives no map link", () => {
  assert.strictEqual(buildMapLink([]), "");
});
