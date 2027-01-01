#!/usr/bin/env python3
"""Self-check for Aidar-Synthetic-Fixtures-v1.0-RC9.json.

This script checks that the fixture DEFINITIONS are internally consistent:
counts equal the listed sets, the two-clock expected answers follow from the
listed versions under the published interval rule, and weekdays and date
arithmetic are right.

It is NOT a test of Aidar. Passing it proves nothing about any build.
Every acceptance case that uses these fixtures stays NOT_RUN until it is
executed against a real build and recorded privately.

Usage: python3 docs/rc9/tools/check_fixtures.py [path-to-json]
Standard library only.
"""
import json
import os
import re
import sys
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT = os.path.join(HERE, "..", "Aidar-Synthetic-Fixtures-v1.0-RC9.json")

failures = []
checks = 0


def check(cond, msg):
    global checks
    checks += 1
    if not cond:
        failures.append(msg)


def ts(s):
    return datetime.fromisoformat(s)


def resolve(versions, effective_at, known_at):
    """Visibility rule of TA 14D step 4. Starts inclusive, ends exclusive, null end is open."""
    e, k = ts(effective_at), ts(known_at)
    hits = []
    for v in versions:
        vf, vt = ts(v["valid_from"]), v.get("valid_to")
        ra, sa = ts(v["recorded_at"]), v.get("superseded_at")
        if vf <= e and (vt is None or e < ts(vt)) and ra <= k and (sa is None or k < ts(sa)):
            hits.append(v)
    return hits


def check_queries(name, versions, queries):
    for q in queries:
        hits = resolve(versions, q["effective_at"], q["known_at"])
        check(len(hits) <= 1, f"{name}: more than one visible version for {q['effective_at']} / {q['known_at']}")
        got = hits[0]["value"] if hits else "not recorded"
        got_id = hits[0]["id"] if hits else None
        check(got == q["expected_answer"], f"{name}: expected {q['expected_answer']} got {got} for {q['effective_at']} / {q['known_at']}")
        check(got_id == q["expected_version"], f"{name}: expected version {q['expected_version']} got {got_id}")


def check_replay(name, facts, revoked, versions, queries):
    """Second, independent route to the answers: the latest usable asserted fact that covers the instant. Also swept day by day."""
    facts = [f for f in facts if f["rests_on"] != revoked]
    def answer(eff, known):
        hit = [f for f in facts if ts(f["valid_from"]) <= ts(eff) and ts(f["recorded_at"]) <= ts(known)]
        return max(hit, key=lambda f: ts(f["recorded_at"]))["value"] if hit else "not recorded"
    for q in queries:
        check(answer(q["effective_at"], q["known_at"]) == q["expected_answer"], f"{name}: replay differs for {q['effective_at']} / {q['known_at']}")
    bad = 0
    for e in range(1, 29):
        for k in range(1, 29):
            eff, known = f"2027-02-{e:02d}T12:00:00-05:00", f"2027-02-{k:02d}T12:00:00-05:00"
            hits = resolve(versions, eff, known)
            got = hits[0]["value"] if len(hits) == 1 else "not recorded" if not hits else "two rows"
            bad += got != answer(eff, known)
    check(bad == 0, f"{name}: {bad} of 784 day pairs differ between the visible rows and the replay")


def by_id(doc):
    return {f["id"]: f for f in doc["fixtures"]}


def check_home(fx):
    items = fx["items"]
    exp = fx["expected"]
    names = {"overdue": "overdue", "due_today": "due_today", "waiting": "waiting_on_others", "approval": "approval_needed",
             "reminder": "active_reminders", "pending_writeback": "pending_writeback", "failure": "processing_failures"}
    sets = {}
    for b, label in names.items():
        sets[b] = sorted(i["id"] for i in items if b in i["buckets"])
        check(sets[b] == sorted(exp["sets"][label]), f"FX-HOME-0412: set {label} differs")
        check(len(sets[b]) == exp["counts"][label], f"FX-HOME-0412: count {label} differs")
    union = sorted(set(sets["overdue"]) | set(sets["due_today"]) | set(sets["waiting"]) | set(sets["approval"]) | set(sets["failure"]))
    check(union == sorted(exp["sets"]["needs_attention"]), "FX-HOME-0412: attention union differs")
    check(len(union) == exp["counts"]["needs_attention"] == exp["distinct_items"] == 5, "FX-HOME-0412: attention must be 5 distinct items")
    memberships = sum(len(sets[b]) for b in ("overdue", "due_today", "waiting", "approval"))
    check(memberships == exp["category_memberships_overdue_due_waiting_approval"] == 7, "FX-HOME-0412: memberships must be 7")
    check(len(fx["agenda_today"]) == exp["counts"]["agenda_today"] == 4, "FX-HOME-0412: agenda must be 4")
    as_of = ts(fx["clock"]["as_of"])
    check(as_of.strftime("%A") == fx["clock"]["weekday"] == "Monday", "FX-HOME-0412: 12 April 2027 must be a Monday")
    later = sorted(e["local_time"] for e in fx["agenda_today"] if e["local_time"] > as_of.strftime("%H:%M"))
    check(later[0] == exp["next_appointment_local"], "FX-HOME-0412: next appointment differs")
    for key in ("widget_projection_full_coverage", "widget_projection_mail_unverified"):
        w = exp[key]["counts"]
        check(w["attention"] == 5 and w["waiting"] == 2 and w["agenda"] == 4 and w["inbox"] == fx["inbox_open_items"], f"FX-HOME-0412: {key} counts differ")
    check(exp["widget_projection_mail_unverified"]["counts"]["mail"] is None, "FX-HOME-0412: unverified mail must be null, not zero")
    a = next(i for i in items if i["id"] == "A")
    check(ts(a["due_at"]) < as_of, "FX-HOME-0412: A must be past its deadline at 08:35")
    nh = fx["variants"]["life_scope_without_health_scope"]
    marked = {r["id"] for r in nh["health_marked_rows"]}
    ne = nh["expected"]
    left = [i for i in items if i["id"] not in marked]
    nsets = {b: sorted(i["id"] for i in left if b in i["buckets"]) for b in names}
    for b, label in names.items():
        check(nsets[b] == sorted(ne["sets"][label]) and len(nsets[b]) == ne["counts"][label], f"FX-HOME-0412 no health scope: {label} differs")
    nunion = sorted(set(nsets["overdue"]) | set(nsets["due_today"]) | set(nsets["waiting"]) | set(nsets["approval"]) | set(nsets["failure"]))
    check(nunion == sorted(ne["sets"]["needs_attention"]) and len(nunion) == ne["counts"]["needs_attention"] == 4, "FX-HOME-0412 no health scope: attention must be 4")
    check(sum(len(nsets[b]) for b in ("overdue", "due_today", "waiting", "approval")) == ne["category_memberships_overdue_due_waiting_approval"], "FX-HOME-0412 no health scope: memberships")
    nag = [e for e in fx["agenda_today"] if e["id"] not in marked]
    check([e["id"] for e in nag] == ne["agenda_ids"] and len(nag) == ne["counts"]["agenda_today"], "FX-HOME-0412 no health scope: agenda")
    check(min(e["local_time"] for e in nag if e["local_time"] > as_of.strftime("%H:%M")) == ne["next_appointment_local"], "FX-HOME-0412 no health scope: next appointment")
    order = [x.strip() for x in ne["order_of_needs_attention"].split(",")]
    base = [x.strip() for x in exp["order_of_needs_attention"].split(":")[1].split(",")]
    check(order == [x for x in base if x not in marked] and order[:3] == ne["top_three"], "FX-HOME-0412 no health scope: order")
    check([r["service"] for r in fx["service_rows"] if r["service"] != "SVC-05"] == ne["service_rows_shown"], "FX-HOME-0412 no health scope: service rows")
    six = next(r for r in fx["service_rows"] if r["service"] == "intake")["daily_log_entries"]
    check(six - sum(r["kind"] == "Daily Log entry" for r in nh["health_marked_rows"]) == ne["daily_log_entries"], "FX-HOME-0412 no health scope: log entries")
    check("clinic" not in ne["brief_headline"].lower(), "FX-HOME-0412 no health scope: headline")
    for i in items:
        if "due_date" in i and "due_today" in i["buckets"]:
            check(i["due_date"] == as_of.date().isoformat(), f"FX-HOME-0412: {i['id']} due date must be today")


def check_multi_valued(mv):
    """Values of a multi-valued fact, once from the stored rows and once by replaying the usable assertions."""
    name = "FX-NORTHWIND multi-valued"
    rows = mv["versions_before_revocation"]
    facts = [r for r in rows if r["kind"].startswith("assertion")]
    def stored(eff, known):
        return sorted(r["value"] for r in resolve(rows, eff, known) if r["polarity"])
    def replay(fs, eff, known):
        last = {}
        for f in sorted(fs, key=lambda f: ts(f["recorded_at"])):
            if ts(f["valid_from"]) <= ts(eff) and ts(f["recorded_at"]) <= ts(known):
                last[f["value"]] = f["polarity"]
        return sorted(v for v, holds in last.items() if holds)
    left = [f for f in facts if f["rests_on"] != "MV-S2"]
    for q in mv["queries"]:
        at = (q["effective_at"], q["known_at"])
        check(stored(*at) == replay(facts, *at) == q["expected_values"], f"{name}: values at {at}")
        check(replay(left, *at) == q["expected_values_after_revocation"], f"{name}: values after the revocation at {at}")
    second = facts + mv["second_correction"]["assertions_added"]
    for q in mv["second_correction"]["queries"]:
        check(replay(second, q["effective_at"], q["known_at"]) == q["expected_values"], f"{name}: second correction at {q['effective_at']}")
    bad = 0
    for e in range(1, 29):
        for k in range(1, 29):
            at = (f"2027-02-{e:02d}T12:00:00-05:00", f"2027-02-{k:02d}T12:00:00-05:00")
            bad += stored(*at) != replay(facts, *at)
            bad += e >= 8 and k >= 13 and "Phone" in stored(*at)
    check(bad == 0, f"{name}: {bad} day pairs differ or still return the replaced value")


def check_northwind(fx):
    wd = fx["clock"]["weekdays"]
    for k, v in wd.items():
        check(date.fromisoformat(k).strftime("%A") == v, f"FX-NORTHWIND: weekday of {k}")
    check_queries("FX-NORTHWIND brd", fx["versions"], fx["queries_brd"])
    check([q["expected_answer"] for q in fx["queries_brd"]] == ["Friday", "Monday", "Friday"], "FX-NORTHWIND: BRD 13H answers must be Friday, Monday, Friday")
    check_queries("FX-NORTHWIND boundary", fx["versions"], fx["queries_boundary"])
    rv = fx["variants"]["note_revoked_no_independent_support"]
    check_queries("FX-NORTHWIND revoked", rv["visible_versions_after_rebuild"], rv["queries"])
    for v in rv["visible_versions_after_rebuild"]:
        check("NW-S2" not in v["support"] and "NW-D1" not in v["support"], "FX-NORTHWIND: revoked variant must not depend on the note")
    check_queries("FX-NORTHWIND independent", fx["versions"], fx["variants"]["independent_evidence"]["queries"])
    ch = fx["variants"]["chained_correction_first_source_revoked"]
    check_queries("FX-NORTHWIND chained, before", ch["versions_before_revocation"], ch["queries_before_revocation"])
    check_replay("FX-NORTHWIND chained, before", ch["asserted_facts"], None, ch["versions_before_revocation"], ch["queries_before_revocation"])
    for case in [ch] + ch["other_revocations"]:
        name = f"FX-NORTHWIND chained, {case['revoked_source']} revoked"
        check_queries(name, case["visible_versions_after_rebuild"], case["queries"])
        check_replay(name, ch["asserted_facts"], case["revoked_source"], case["visible_versions_after_rebuild"], case["queries"])
        gone = next(a["value"] for a in ch["asserted_facts"] if a["rests_on"] == case["revoked_source"])
        check(all(v["value"] != gone for v in case["visible_versions_after_rebuild"]), f"{name}: the withdrawn value is still visible")
        check(all(case["revoked_source"] not in v["support"] for v in case["visible_versions_after_rebuild"]), f"{name}: a visible row names the revoked source")
    check_multi_valued(fx["variants"]["multi_valued_value_replaced"])
    se = fx["side_effects_expected"]
    check(se["calendar_occurrences_moved"] == 0 and se["calendar_proposals_created"] == 1 and se["tasks_created_by_the_confirmation"] == 0, "FX-NORTHWIND: side effects")
    # knowledge intervals of one fact key must not overlap for the same effective instant
    vs = fx["versions"]
    for i, a in enumerate(vs):
        for b in vs[i + 1:]:
            eff = ts(a["valid_from"]) < (ts(b["valid_to"]) if b["valid_to"] else datetime.max.replace(tzinfo=ts(a["valid_from"]).tzinfo)) and \
                  ts(b["valid_from"]) < (ts(a["valid_to"]) if a["valid_to"] else datetime.max.replace(tzinfo=ts(a["valid_from"]).tzinfo))
            kno = ts(a["recorded_at"]) < (ts(b["superseded_at"]) if b["superseded_at"] else datetime.max.replace(tzinfo=ts(a["valid_from"]).tzinfo)) and \
                  ts(b["recorded_at"]) < (ts(a["superseded_at"]) if a["superseded_at"] else datetime.max.replace(tzinfo=ts(a["valid_from"]).tzinfo))
            check(not (eff and kno), f"FX-NORTHWIND: versions {a['id']} and {b['id']} overlap on both clocks")


def check_morning(fx):
    seeded = next(s for s in fx["scenes"] if s["id"] == "SEEDED")
    items, exp = seeded["items"], seeded["expected"]
    def ids(b):
        return sorted(i["id"] for i in items if b in i["buckets"])
    union = sorted(set(ids("overdue")) | set(ids("due_today")) | set(ids("waiting")) | set(ids("approval")) | set(ids("failure")))
    check(union == sorted(exp["sets"]["needs_attention"]) and len(union) == exp["counts"]["needs_attention"], "FX-MORNING-SEED: attention")
    check(len(ids("due_today")) == exp["counts"]["due_today"], "FX-MORNING-SEED: due today")
    check(len(ids("waiting")) == exp["counts"]["waiting_on_others"], "FX-MORNING-SEED: waiting")
    check(len(ids("approval")) == exp["counts"]["approval_needed"], "FX-MORNING-SEED: approval")
    check(len(ids("reminder")) == exp["counts"]["active_reminders"], "FX-MORNING-SEED: reminders")
    check(len(seeded["agenda_today"]) == exp["counts"]["agenda_today"], "FX-MORNING-SEED: agenda")
    check(ts(seeded["clock"]["as_of"]).strftime("%A") == seeded["clock"]["weekday"], "FX-MORNING-SEED: weekday")
    ev = {e["id"]: e for e in seeded["agenda_today"]}
    check(ev["EV-CLIENT"]["local_time"] < ev["EV-NW-0212"]["end"], "FX-MORNING-SEED: the two work events must overlap")


def check_exam(fx):
    exp = fx["expected"]
    ex = {e["id"]: e for e in fx["examinations"]}
    def current_rows(e):
        revs = e["reports"][0]["revisions"]
        return revs[-1].get("rows", [])
    a1, a2, a0 = current_rows(ex["EX-A1"]), current_rows(ex["EX-A2"]), current_rows(ex["EX-A0"])
    check(len(a1) == exp["current_rows"]["EX-A1"], "FX-EXAM: EX-A1 row count")
    check(len(a2) == exp["current_rows"]["EX-A2"], "FX-EXAM: EX-A2 row count")
    check(len(a0) == exp["current_rows"]["EX-A0"], "FX-EXAM: EX-A0 row count")
    check(len(a1) + len(a2) == exp["current_rows"]["same_day_2027-02-10_for_U-A1"], "FX-EXAM: same-day row count")
    check(len({r["panel"] for r in a1}) == exp["panels"]["EX-A1"] and len({r["panel"] for r in a2}) == exp["panels"]["EX-A2"], "FX-EXAM: panel counts")
    check(ex["EX-A1"]["collected"][:10] == ex["EX-A2"]["collected"][:10] and ex["EX-A1"]["facility"] != ex["EX-A2"]["facility"], "FX-EXAM: two same-day exams at different laboratories")
    ids = [r["row"] for r in a0 + a1 + a2]
    check(len(ids) == len(set(ids)), "FX-EXAM: row IDs must be unique")
    kinds = {r["kind"] for r in a1 + a2}
    check({"numeric", "missing", "limit", "qualitative", "text"} <= kinds, "FX-EXAM: all result kinds present")
    conv = exp["same_day_glucose"]["conversion"]["converted"]
    check(conv == f"{97 / 18.016:.2f} mmol/L", "FX-EXAM: glucose conversion")
    ldl = next(r for r in a1 if r["row"] == "EX-A1-02")
    check(ldl["value"] == exp["history_ldl"][1]["value"], "FX-EXAM: corrected LDL value is the displayed one")
    statuses = [r["status"] for r in ex["EX-A1"]["reports"][0]["revisions"]]
    check(statuses == ["preliminary", "final", "corrected"], "FX-EXAM: revision states")


def check_renewal(fx):
    ev = fx["event"]
    check((date.fromisoformat(ev["term_end"]) - timedelta(days=60)).isoformat() == "2027-02-11", "FX-RENEWAL: notice date is 60 days before term end")
    q = next(s for s in fx["sources"] if s["id"] == "DOC-QUOTE")
    cur = q["revisions"][-1]["premium"]["amount"]
    prior = next(s for s in fx["sources"] if s["id"] == "DOC-POLICY-PRIOR")["revisions"][0]["premium"]["amount"]
    diff = float(cur) - float(prior)
    check(f"+{diff:.2f} CAD (+{diff / float(prior) * 100:.1f}%)" == fx["expected"]["comparison"]["change_vs_prior"], "FX-RENEWAL: premium change")
    check(any(e["status"] == "suggested" and e.get("test_action") == "reject" for e in fx["edges"]), "FX-RENEWAL: one suggested edge to reject")


def active_case(t):
    """83 active AT cases, and the baseline parity checks BPC-OPH-01 to 24 and BPC-PAA-01 to 34."""
    parts = t.split("-")
    try:
        n = int(parts[-1])
    except ValueError:
        return False
    if parts[:-1] == ["AT"]:
        return (1 <= n <= 64) or n in (66, 68, 69, 70, 71, 72, 76, 77, 78) or (82 <= n <= 91)
    if parts[:-1] == ["BPC", "OPH"]:
        return 1 <= n <= 24
    if parts[:-1] == ["BPC", "PAA"]:
        return 1 <= n <= 34
    return False


def check_ids(doc):
    ids = [f["id"] for f in doc["fixtures"]]
    check(len(ids) == len(set(ids)), "duplicate fixture IDs")
    check([i["id"] for i in doc["index"]] == ids, "index does not match fixtures")
    for f in doc["fixtures"]:
        check(f["detail_level"] in ("EXACT", "OUTLINE"), f"{f['id']}: detail level")
        for t in f.get("used_by", {}).get("tests", []):
            check(active_case(t), f"{f['id']}: {t} is not an active acceptance case or baseline parity check")
    check(doc["execution_status"] == "NOT_RUN", "execution status must be NOT_RUN")


def dec(x):
    return Decimal(str(x))


def day(s):
    return date.fromisoformat(s[:10])


def to_utc(s):
    return ts(s).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")


def check_finveh(fx, allfx):
    rows = {r["id"]: r for r in fx["rows"]}
    exp = fx["expected"]
    counted = [r for r in fx["rows"] if r.get("counts_as_expense") is True]
    check(sorted(r["id"] for r in counted) == sorted(exp["rows_in_that_total"]), "FX-FINVEH: rows in the running-cost total")
    check(sum(dec(r["amount"]) for r in counted) == dec(exp["vehicle_running_cost_paid_and_verified"]), "FX-FINVEH: running-cost total")
    for r in counted:
        check(r["payment_status"] == "paid" and r["evidence_status"] == "verified", f"FX-FINVEH: {r['id']} must be paid and verified to count")
    fuel = rows["FV-04"]
    gross = (dec(fuel["litres"]) * dec(fuel["unit_price"])).quantize(Decimal("0.01"))
    check(gross == dec(fuel["gross"]), "FX-FINVEH: fuel gross is litres times unit price")
    check(dec(fuel["gross"]) - dec(fuel["discount"]) == dec(fuel["amount"]), "FX-FINVEH: fuel paid is gross minus discount")
    check(dec(exp["tax"]["known_total"]) == sum(dec(r["tax_amount"]) for r in counted if r.get("tax_amount")), "FX-FINVEH: known tax total")
    check(exp["tax"]["rows_with_unknown_tax"] == [r["id"] for r in counted if r.get("tax_amount") is None], "FX-FINVEH: rows with unknown tax")
    wallet = dec(rows["FV-01"]["amount"]) - sum(dec(r["amount"]) for r in fx["rows"] if r.get("paid_from") == "stored-value wallet")
    check(wallet == dec(exp["wallet_balance_after"]), "FX-FINVEH: wallet balance")
    check(dec(rows["FV-05"]["amount"]) + dec(rows["FV-06"]["amount"]) == dec(exp["annual_fee_net"]), "FX-FINVEH: fee and rebate net to zero")
    inv, rc = rows["FV-07"], rows["FV-08"]
    check(dec(inv["net"]) + dec(inv["tax"]) == dec(inv["total"]), "FX-FINVEH: invoice total")
    check(dec(inv["total"]) - dec(rc["amount"]) == dec(exp["receivable"]["outstanding"]), "FX-FINVEH: receivable outstanding")
    check((day(inv["date"]) + timedelta(days=30)).isoformat() == exp["receivable"]["check_date"], "FX-FINVEH: 30-day invoice check")
    km = exp["trip_distance_km"]
    trips = fx["trips"]
    check(sum(dec(t["km"]) for t in trips) == dec(km["total"]), "FX-FINVEH: trip distance total")
    check(sum(dec(t["km"]) for t in trips if t["verified_class"] == "business with documented purpose") == dec(km["business_documented"]), "FX-FINVEH: documented business distance")
    check(sum(dec(t["km"]) for t in trips if t["verified_class"] is None) == dec(km["candidate_not_counted_as_business"]), "FX-FINVEH: candidate distance")
    last = max(fx["vehicle"]["odometer_readings"], key=lambda r: r["date"])
    check(last["km"] == exp["latest_reliable_odometer"]["km"], "FX-FINVEH: latest odometer")
    check((date(2027, 4, 10) - day(last["date"])).days > 30, "FX-FINVEH: odometer reading older than 30 days on 2027-04-10")
    v = fx["variants"]["expense_entered_without_a_receipt"]
    e, before, after = v["entry"], v["expected_before_a_receipt"], v["expected_after_the_receipt"]
    total = dec(exp["vehicle_running_cost_paid_and_verified"])
    check(e["id"] not in rows and e["evidence_status"] == "no_receipt", "FX-FINVEH: the entered expense is not one of the rows")
    check(dec(before["vehicle_running_cost_paid_and_verified"]) == total, "FX-FINVEH: an expense without a receipt changes no total")
    check(before["not_counted"] == {"reason": "no_receipt", "rows": [e["id"]], "sum": {e["currency"]: e["amount"]}}, "FX-FINVEH: it is listed with its own sum")
    check(dec(after["vehicle_running_cost_paid_and_verified"]) == total + dec(e["amount"]) and after["not_counted"]["rows"] == [], "FX-FINVEH: it counts once after its receipt")
    for c in v["similar_entry_check"]["cases"]:
        near = c["currency"] == e["currency"] and dec(c["amount"]) == dec(e["amount"]) and abs((day(c["date"]) - day(e["date"])).days) <= 3
        check(c["similar_shown"] == near, f"FX-FINVEH: similar entry {c['id']}")


def check_dates(fx, allfx):
    def status_on(r, on):
        """The status column is the status on the as-of date. Later changes are listed with their day."""
        past = [c for c in r.get("status_changes", []) if day(c["on"]) <= on]
        return max(past, key=lambda c: c["on"])["to"] if past else r["status"]

    def listed(r, on):
        left, st = (day(r["date"]) - on).days, status_on(r, on)
        return (st == "watching" and left <= max(r["lead_days"])) or (st not in ("done", "retired") and 0 <= left <= 30)
    as_of = day(fx["as_of"])
    due = []
    for r in fx["rows"]:
        want = [(day(r["date"]) - timedelta(days=n)).isoformat() for n in sorted(r["lead_days"], reverse=True)]
        check(r["reminders"] == want, f"FX-DATES: reminders of {r['id']}")
        left = (day(r["date"]) - as_of).days
        check(r["days_left"] == left, f"FX-DATES: days left of {r['id']}")
        check(r["overdue"] == (left < 0), f"FX-DATES: overdue mark of {r['id']}")
        for c in r.get("status_changes", []):
            check(day(c["on"]) > as_of, f"FX-DATES: a listed status change of {r['id']} is later than the as-of date")
            check(c["to"] != "reminder" or c["on"] in r["reminders"], f"FX-DATES: {r['id']} enters reminder status on a reminder date")
        if listed(r, as_of):
            due.append(r["id"])
        if r["type"] == "contract":
            check(r["lead_days"] == [max(60, r["notice_days"] + 30)], f"FX-DATES: contract lead of {r['id']}")
    check(due == fx["expected"]["due_check_on_as_of"], "FX-DATES: due check on the as-of date")
    later = date(2027, 4, 14)
    due2 = [r["id"] for r in fx["rows"] if listed(r, later)]
    check(due2 == fx["expected"]["due_check_on_2027-04-14"], "FX-DATES: due check on 2027-04-14")
    late = [r for r in fx["rows"] if status_on(r, later) == "watching" and day(r["date"]) < later]
    over = fx["expected"]["overdue_on_2027-04-14"]
    check([r["id"] for r in late] == [over["row"]] and over["days_left"] == (day(late[0]["date"]) - later).days, "FX-DATES: the one overdue row on 2027-04-14")
    check(over["row"] in due2, "FX-DATES: the overdue row is in the due check")
    settled = [r["id"] for r in fx["rows"] if r["status"] == "done"]
    check(settled == ["DT-21"] and not set(settled) & set(due + due2), "FX-DATES: a settled row is not listed")
    check([r["id"] for r in fx["rows"] if status_on(r, later) == "reminder" and r["id"] in due2] == ["DT-22"], "FX-DATES: a row in reminder status is still listed")
    check([r["lead_days"] for r in fx["rows"] if r["type"] == "membership renewal"] == [[30]], "FX-DATES: membership renewal lead")
    bill = next(r for r in fx["rows"] if r["type"] == "bill")
    pct = ((dec(bill["amount"]) - dec(bill["last_amount"])) / dec(bill["last_amount"]) * 100).quantize(Decimal("0.1"))
    check(str(pct) == bill["change_percent"] and bill["change_flag"] == (pct > 10), "FX-DATES: bill change")
    dv = {x["id"]: x for x in fx["derived"]}
    check(dv["DT-13"]["signal"] == (day(dv["DT-13"]["document_expiry"]) < day(dv["DT-13"]["needed_until"])), "FX-DATES: passport signal")
    check(day(dv["DT-13"]["needed_until"]) == date(2028, 3, 10), "FX-DATES: six months after the return date")
    check((day(dv["DT-14"]["issued"]) + timedelta(days=30)).isoformat() == dv["DT-14"]["check_date"], "FX-DATES: invoice check date")
    check((day(dv["DT-15"]["last_verified_exchange"]) + timedelta(days=dv["DT-15"]["cadence_days"])).isoformat() == dv["DT-15"]["due"], "FX-DATES: contact cadence")
    check((day(dv["DT-16"]["sent"]) + timedelta(days=7)).isoformat() == dv["DT-16"]["review_due"], "FX-DATES: waiting item review")
    check((day(dv["DT-17"]["first_proposed"]) + timedelta(days=7)).isoformat() == dv["DT-17"]["expires_without_decision"], "FX-DATES: proposal expiry")
    check(dv["DT-18"]["reminders"][1] == (day(dv["DT-18"]["verified_expiry"]) - timedelta(days=7)).isoformat(), "FX-DATES: offer reminder")
    ta = {x["id"]: x for x in fx["task_and_agenda"]}
    moved = ta["TA-2"]
    check(to_utc(moved["after"]) == moved["after_utc"] == to_utc(moved["shown_in_berlin"]), "FX-DATES: the moved appointment is one instant in both zones")
    check(moved["shown_in_berlin"][11:16] == "15:30" and moved["after"][11:16] == "09:30", "FX-DATES: wall times of the moved appointment")
    check(len(ta) == 4 and fx["task_and_agenda_expected"]["targets_changed"] == 1, "FX-DATES: four task and agenda cases, one target changed")


def check_health_expenses(h, hi1):
    name, exp = "FX-HEALTH-CALC expenses", h["expected"]
    invoices = {i["id"]: i for i in h["invoices"]}
    claims = {c["id"]: c for c in h["claims"]}
    check(len(invoices) == len(h["invoices"]) == exp["number_of_invoices"], f"{name}: every invoice once")
    for p in h["payments"]:
        cl = claims.get(p["claim"])
        check(p["currency"] == invoices[p["invoice"]]["currency"] and (cl is None or cl["invoice"] == p["invoice"]) and (p["payer"] == "insurer") == (cl is not None), f"{name}: links of {p['id']}")
        check(cl is None or p["paid_on"] >= cl["decided_on"] >= cl["sent_on"], f"{name}: dates of {p['id']}")
    def paid(**k):
        return sum((dec(p["amount"]) for p in h["payments"] if all(p[a] == b for a, b in k.items())), dec("0"))
    totals = {}
    check([r["invoice"] for r in exp["per_invoice"]] == list(invoices), f"{name}: one row per invoice")
    for r in exp["per_invoice"]:
        i = invoices[r["invoice"]]
        net = dec(i["amount"]) - dec(i["discount"])
        pat, ins = paid(invoice=i["id"], payer="patient", recipient="provider"), paid(invoice=i["id"], payer="insurer", recipient="provider")
        left = net - pat - ins - dec(i["write_offs"])
        totals[i["currency"]] = totals.get(i["currency"], dec("0")) + left
        check((dec(r["discounted"]), dec(r["patient_to_provider"]), dec(r["insurer_to_provider"]), dec(r["provider_receipts"])) == (net, pat, ins, pat + ins), f"{name}: amounts of {i['id']}")
        check(dec(r["outstanding"]) == left and dec(r["insurer_to_patient"]) == paid(invoice=i["id"], payer="insurer", recipient="patient"), f"{name}: outstanding of {i['id']}")
        check(r["service_year"] == day(i["service_date"]).year and r["payment_years"] == sorted({day(p["paid_on"]).year for p in h["payments"] if p["invoice"] == i["id"]}), f"{name}: years of {i['id']}")
    one = next(r for r in exp["per_invoice"] if r["invoice"] == hi1["id"])
    check(all(invoices[hi1["id"]][k] == hi1[k] for k in ("amount", "discount", "write_offs")) and one["outstanding"] == hi1["expected_outstanding"] and one["provider_receipts"] == hi1["provider_receipts"], f"{name}: HI-1 agrees with the invoice above")
    check({k: dec(v) for k, v in exp["outstanding_per_currency"].items()} == totals, f"{name}: outstanding per currency")
    late, waiting = [], []
    for r in exp["per_claim"]:
        cl, got = claims[r["claim"]], paid(claim=r["claim"])
        if cl["approved"] is None:
            waiting.append(cl["id"])
            check(got == 0 and r["approved"] is None and r["approved_and_not_paid"] is None and r["state"] == "waiting_for_a_decision", f"{name}: {cl['id']} has no decision")
        else:
            rest = dec(cl["approved"]) - got
            if rest:
                late.append(cl["id"])
            check(r["approved"] == cl["approved"] and dec(r["paid"]) == got and dec(r["approved_and_not_paid"]) == rest >= 0 and r["state"] == ("paid" if not rest else "part_paid" if got else "not_paid"), f"{name}: state of {cl['id']}")
        check(dec(cl["claimed"]) <= dec(invoices[cl["invoice"]]["amount"]) and (cl["order"] == 1) == (cl["follows"] is None), f"{name}: order of {cl['id']}")
    check(late == exp["claims_approved_and_not_fully_paid"] and waiting == exp["claims_waiting_for_a_decision"] and len(exp["per_claim"]) == len(claims), f"{name}: claim lists")
    for b, r in zip(h["benefits"], exp["per_benefit"]):
        known = b["limit"] is not None and b["used_as_the_insurer_states"] is not None
        check(r["benefit"] == b["id"] and (dec(r["left"]) == dec(b["limit"]) - dec(b["used_as_the_insurer_states"]) if known else (r["left"] is None and r["shown"] == "not recorded")), f"{name}: benefit {b['id']}")
    open_cad = [r for r in exp["per_claim"] if claims[r["claim"]]["currency"] == "CAD"]
    fig = exp["approved_and_not_yet_paid"]["CAD"]
    check(dec(fig["value"]) == sum((dec(r["approved_and_not_paid"]) for r in open_cad if r["approved_and_not_paid"] is not None), dec("0")), f"{name}: approved and not yet paid")
    check(fig["rows_left_out"] == [r["claim"] for r in open_cad if r["approved_and_not_paid"] is None] and fig["verified"] == (not fig["rows_left_out"]), f"{name}: claims left out of approved and not yet paid")
    check(all((b["limit_state"] == "amount") == (b["limit"] is not None) and b["limit_state"] in ("amount", "no_limit", "as_text", "not_recorded") for b in h["benefits"]), f"{name}: state of a limit")
    for r in h["refund_cases"]:
        inv, e = r["invoice"], r["expected"]
        if any(x["currency"] != inv["currency"] for x in r["entries"]):
            check(e["receipts_from_patient"] is None and e["provider_receipts"] is None and e["outstanding"] is None and bool(e["why"]), f"{name}: {r['id']} has no amount")
        else:
            got = sum((dec(x["amount"]) if x["to"] == "provider" else -dec(x["amount"]) for x in r["entries"] if "provider" in (x["from"], x["to"])), dec("0"))
            check(dec(e["provider_receipts"]) == got and dec(e["outstanding"]) == dec(inv["amount"]) - dec(inv["discount"]) - got - dec(inv["write_offs"]), f"{name}: outstanding of {r['id']}")
            net = {w: sum((dec(x["amount"]) if x["from"] == w else -dec(x["amount"]) for x in r["entries"] if w in (x["from"], x["to"])), dec("0")) for w in ("patient", "insurer")}
            check(dec(e["receipts_from_patient"]) == net["patient"] and dec(e["receipts_from_insurer"]) == net["insurer"] and net["patient"] + net["insurer"] == got, f"{name}: receipts by payer of {r['id']}")
    first = h["benefits"][0]
    known_claims = sum((dec(x["approved"]) for x in h["claims"] if x["approved"] and x["plan"] == first["plan"] and invoices[x["invoice"]]["service_date"] >= first["period"][0]), dec("0"))
    check(dec(first["used_as_the_insurer_states"]) != known_claims > 0, f"{name}: the stated use of {first['id']} differs from the claims that Aidar knows")
    check(exp["benefits_without_a_figure"] == [r["benefit"] for r in exp["per_benefit"] if r["left"] is None], f"{name}: benefits without a figure")
    year = exp["paid_in_2027_per_currency"]["CAD"]
    for key, who, to in (("patient_to_provider", "patient", "provider"), ("insurer_to_provider", "insurer", "provider"), ("insurer_to_patient", "insurer", "patient")):
        check(dec(year[key]) == sum(dec(p["amount"]) for p in h["payments"] if p["payer"] == who and p["recipient"] == to and p["currency"] == "CAD" and p["paid_on"].startswith("2027")), f"{name}: paid in 2027, {key}")
    check([c["invoice"] for c in h["tax_choices"] if c["choice"] == "not_chosen"] == exp["tax_choice_missing_for"] and all((c["chosen_by"] is None) == (c["choice"] == "not_chosen") for c in h["tax_choices"]), f"{name}: tax choices")


def check_health_calc(fx, allfx):
    for m in fx["medicines"]:
        if m["dispensed"] and m["quantity"] and m["daily_use"]:
            want = (day(m["dispensed"]) + timedelta(days=int(dec(m["quantity"]) / dec(m["daily_use"])))).isoformat()
        else:
            want = None
        check(m["expected_run_out"] == want, f"FX-HEALTH-CALC: run-out of {m['id']}")
    inv = fx["invoice"]
    check(dec(inv["amount"]) - dec(inv["discount"]) == dec(inv["discounted"]), "FX-HEALTH-CALC: discounted invoice")
    check(dec(inv["discounted"]) - dec(inv["provider_receipts"]) - dec(inv["write_offs"]) == dec(inv["expected_outstanding"]), "FX-HEALTH-CALC: outstanding")
    check_health_expenses(fx["health_expenses"], inv)
    # BRD OPH-13: latest version first, then the test, never a fallback
    src = fx["version_sources"]
    def number(v):
        return 1 if v["version"] in (None, "") else int(dec(v["version"]))
    shown, wrong = 0, {}
    check(set(fx["row_versions"]) == set(fx["expected_current_rows"]), "FX-HEALTH-CALC: every record has an expected current row")
    for rid, versions in fx["row_versions"].items():
        nums = [number(v) for v in versions]
        check(len(set(nums)) == len(nums), f"FX-HEALTH-CALC: {rid} has two rows with one version")
        latest = max(versions, key=number)
        usable = lambda v: v["status"] != "entered_in_error" and not v["superseded_by"] and src[v["source"]] == "authorized"
        for v in versions:
            check(v["superseded_by"] is None or (v["superseded_by"] in fx["row_versions"] and v["superseded_by"] != rid), f"FX-HEALTH-CALC: {rid} superseded_by names another record")
        exp = fx["expected_current_rows"][rid]
        if usable(latest):
            shown += 1
            check(exp["version"] == number(latest) and exp["value"] == latest["value"], f"FX-HEALTH-CALC: current row of {rid}")
            want = latest["status"] if latest["status"] in fx["row_version_rule"]["states_that_stay_current"] else None
            check(exp.get("shown_state") == want, f"FX-HEALTH-CALC: shown state of {rid}")
        else:
            check(exp["version"] is None and exp["value"] is None, f"FX-HEALTH-CALC: {rid} must have no current value")
            rest = [v for v in versions if usable(v)]
            if rest:
                wrong[rid] = max(rest, key=number)["value"]
    check(shown == fx["expected_current_count"], "FX-HEALTH-CALC: number of current records")
    check(wrong == fx["values_a_filter_first_rule_would_show_wrongly"], "FX-HEALTH-CALC: values a filter-first rule would show")


def check_oph_intake(fx, allfx):
    counts = {}
    for f in fx["files"]:
        counts[f["expected_status"]] = counts.get(f["expected_status"], 0) + 1
    check(len(fx["files"]) == 10, "FX-OPH-INTAKE: ten files")
    check(counts == fx["expected"]["counts_by_status"], "FX-OPH-INTAKE: counts by status")
    known = {"done", "duplicate", "another person's document", "on hold", "partial", "skipped", "in progress"}
    check(set(counts) == known, "FX-OPH-INTAKE: every inherited outcome appears")
    st = fx["statements_in_a_conversation"]
    days = {}
    for s in st["statements"]:
        check((s["decided_at"] is None) == (s["decision"] == "waiting"), f"FX-OPH-INTAKE: decision of {s['id']}")
        check(s["decided_at"] is None or ts(s["decided_at"]) > ts(s["said_at"]), f"FX-OPH-INTAKE: {s['id']} is decided after it was said")
        days.setdefault(s["said_at"][:10], [])
        if s["decision"] == "approved":
            days[s["said_at"][:10]].append(s["id"])
    e = st["expected"]
    check([{"day": d, "statements": x} for d, x in days.items() if x] == e["sources"], "FX-OPH-INTAKE: one source for each day with a confirmed statement")
    check([d for d, x in days.items() if not x] == e["days_without_a_source"], "FX-OPH-INTAKE: days without a source")
    check(sum(len(x) for x in days.values()) == e["health_records_written"], "FX-OPH-INTAKE: health records written")
    check([s["id"] for s in st["statements"] if s["decision"] == "waiting"] == e["waiting"], "FX-OPH-INTAKE: waiting statements")
    by = {s["id"]: s for s in st["statements"]}
    kinds = {"home_measurement": "health.observations", "symptom": "health.observations", "allergy": "health.allergies_intolerances",
             "vaccine": "health.immunizations", "medicine_stopped": "health.medication_use"}
    ok = [s["id"] for s in st["statements"] if s["decision"] == "approved"]
    check([r["statement"] for r in e["records"]] == ok, "FX-OPH-INTAKE: one record for each confirmed statement")
    check(all(r["record"] == kinds[by[r["statement"]]["type"]] for r in e["records"]), "FX-OPH-INTAKE: kind of each record")
    stop, med = st["stop"], st["recorded_before"][0]
    said_on = day(by[stop["statement"]]["said_at"][:10])
    check(stop["record_id"] == med["id"] and stop["expected_version"] == med["version"], "FX-OPH-INTAKE: the stop names the recorded medicine")
    check(day(med["since"]) <= day(stop["stopped_on"]) and (said_on - day(stop["stopped_on"])).days == 1, "FX-OPH-INTAKE: yesterday is the local day before the statement")
    rec = next(r for r in e["records"] if r["statement"] == stop["statement"])
    check(rec["record_id"] == med["id"] and rec["version"] == med["version"] + 1 and rec["stopped_on"] == stop["stopped_on"], "FX-OPH-INTAKE: the stop is the next version of the medicine")
    symptoms = {s["id"]: ("safety.urgent" if st["severe_or_worse"][s["id"]] == "yes" else "safety.ask") for s in st["statements"] if s["type"] == "symptom"}
    check(symptoms == e["safety_text"], "FX-OPH-INTAKE: safety text of a symptom")
    check(e["urgent_notices"] == sum(st["severe_or_worse"][i] == "yes" and i in ok for i in symptoms), "FX-OPH-INTAKE: urgent notices")
    for c in e["emergency_card"]:
        t = ts(c["at"])
        wait = {k: [s["id"] for s in st["statements"] if s["type"] == k and ts(s["said_at"]) <= t and (s["decided_at"] is None or ts(s["decided_at"]) > t)] for k in kinds}
        done = {k: [s["id"] for s in st["statements"] if s["type"] == k and s["id"] in ok and ts(s["decided_at"]) <= t] for k in kinds}
        check(c["allergies"] == done["allergy"] and c["allergies_waiting"] == wait["allergy"], f"FX-OPH-INTAKE: allergies on the card at {c['at']}")
        check(c["medicines_in_use"] == ([] if done["medicine_stopped"] else [med["id"]]) and c["medicines_waiting"] == wait["medicine_stopped"], f"FX-OPH-INTAKE: medicines on the card at {c['at']}")


def check_two_clock(fx, allfx):
    seq = fx["sequential_case"]
    versions = seq["versions_after"]
    check_queries("FX-TWO-CLOCK-CONFLICT", versions, seq["queries"])
    done = [s for s in seq["steps"] if s["result"] == "committed"]
    check(len(done) == 2 and len(seq["steps"]) == 3, "FX-TWO-CLOCK-CONFLICT: two commits and one refusal")
    check(ts(done[0]["at"]) < ts(done[1]["at"]), "FX-TWO-CLOCK-CONFLICT: knowledge time strictly increases")
    refused = [s for s in seq["steps"] if s["result"] != "committed"][0]
    check(ts(done[0]["at"]) < ts(refused["at"]) < ts(done[1]["at"]) and refused["expected_version"] == "TC-V1", "FX-TWO-CLOCK-CONFLICT: the refused step carries the stale version")
    live = [v for v in versions if v["superseded_at"] is None]
    check(len(live) == seq["expected_counts"]["confirmed_versions_current_in_knowledge_time"], "FX-TWO-CLOCK-CONFLICT: count of versions current in knowledge time")
    for i, a in enumerate(live):
        for b in live[i + 1:]:
            a_end = ts(a["valid_to"]) if a["valid_to"] else None
            b_end = ts(b["valid_to"]) if b["valid_to"] else None
            overlap = (b_end is None or ts(a["valid_from"]) < b_end) and (a_end is None or ts(b["valid_from"]) < a_end)
            check(not overlap, f"FX-TWO-CLOCK-CONFLICT: {a['id']} and {b['id']} overlap in effective time")
    closed = [v for v in versions if v["superseded_at"]]
    for v in closed:
        check(ts(v["recorded_at"]) < ts(v["superseded_at"]), f"FX-TWO-CLOCK-CONFLICT: {v['id']} closes after it was recorded")
    ro = fx["reverse_order_case"]
    check_queries("FX-TWO-CLOCK-CONFLICT reverse order", ro["versions_after"], ro["queries"])
    first, second = sorted(ro["reports"], key=lambda r: r["order"])
    check(ts(first["ingested"]) < ts(second["ingested"]) and day(first["observed"]) > day(second["observed"]), "FX-TWO-CLOCK-CONFLICT: the later report is ingested first")
    check(first["effective_date"] is None and ro["review"]["decisions"] == 1, "FX-TWO-CLOCK-CONFLICT: one unknown effective date and one review")
    check(all(ts(v["recorded_at"]) == ts(ro["review"]["at"]) for v in ro["versions_after"]), "FX-TWO-CLOCK-CONFLICT: nothing is confirmed before the review")
    a, b = ro["versions_after"]
    check(ts(a["valid_to"]) == ts(b["valid_from"]), "FX-TWO-CLOCK-CONFLICT: the two segments meet without a gap or overlap")


def check_ahl(fx, allfx):
    se = fx["slot_expectation"]
    wk = se["week_2027-02-08_to_02-14"]
    check(wk["expected_slots"] == 14 and wk["verified_receipts"] + len(wk["missed"]) == 14, "FX-AHL: week slot accounting")
    for key in ("clock_change_spring", "clock_change_autumn"):
        for k, v in se[key].items():
            if k == "expected_slots_per_day":
                continue
            check(len(v) == se[key]["expected_slots_per_day"], f"FX-AHL: slots on {k}")
            check([x["local"][11:16] for x in v] == ["06:30", "21:00"], f"FX-AHL: wall times on {k}")
            for x in v:
                check(to_utc(x["local"]) == x["utc"], f"FX-AHL: UTC of {x['local']}")
    sp = se["clock_change_spring"]
    check(sp["2027-03-13"][0]["utc"][11:] != sp["2027-03-14"][0]["utc"][11:], "FX-AHL: the UTC time moves across the clock change")
    check(len({b["id"] for b in fx["batches"]}) == len(fx["batches"]), "FX-AHL: batch IDs unique")
    sl = next(b for b in fx["batches"] if b["id"] == "HB-10")
    elapsed = int((ts(sl["end"]) - ts(sl["start"])).total_seconds() // 60)
    wall = (int(sl["end"][11:13]) * 60 + int(sl["end"][14:16])) + 24 * 60 - (int(sl["start"][11:13]) * 60 + int(sl["start"][14:16]))
    check(elapsed == sl["expected_minutes"] == 415 and wall == elapsed + 60, "FX-AHL: sleep across the clock change is one hour shorter than the wall-clock difference")


def check_mail(fx, allfx):
    check_mail_buttons(fx, allfx)
    msgs = fx["messages"]
    kinds = {"filed record", "open item", "event entry", "no action"}
    counts = {}
    for m in msgs:
        counts[m["expected_disposition"]] = counts.get(m["expected_disposition"], 0) + 1
    check(set(counts) == kinds, "FX-MAIL: all four dispositions appear")
    check(counts == fx["expected"]["dispositions"] and sum(counts.values()) == fx["expected"]["items_with_exactly_one_disposition"] == len(msgs), "FX-MAIL: disposition counts")
    for k, v in fx["outlook_slots"].items():
        if not isinstance(v, dict) or "count" not in v:
            continue
        hours = range(8, 23)
        check(v["count"] == len(hours) == 15, f"FX-MAIL: fifteen slots on {k}")
        check(v["first"]["local"][11:16] == "08:00" and v["last"]["local"][11:16] == "22:00", f"FX-MAIL: first and last slot on {k}")
        check(to_utc(v["first"]["local"]) == v["first"]["utc"] and to_utc(v["last"]["local"]) == v["last"]["utc"], f"FX-MAIL: UTC of the slots on {k}")
    check(40 + 40 + 5 == 85, "FX-MAIL: paging arithmetic")
    check({"inbox", "junk", "sent"} == {m["folder"] for m in msgs}, "FX-MAIL: inbox, junk and sent all present")


def check_family(fx, allfx):
    exp = fx["expected"]
    check(len(fx["members"]) == exp["members_listed_before_merge"] and exp["members_listed_after_merge"] == len(fx["members"]) - 1, "FX-FAMILY: member counts around the merge")
    corrected = {h["corrects"] for h in fx["history"] if h.get("corrects")}
    shown = [h["id"] for h in fx["history"] if h["state"] == "current" and h["id"] not in corrected]
    check(shown == exp["history_rows_in_views"], "FX-FAMILY: history rows in views")
    check(sorted(exp["history_rows_omitted"]) == sorted(h["id"] for h in fx["history"] if h["id"] not in shown), "FX-FAMILY: history rows omitted")
    ids = {m["id"] for m in fx["members"]}
    check(all(r["from"] in ids and r["to"] in ids for r in fx["relationships"]), "FX-FAMILY: relationships point at listed members")


def check_search(fx, allfx):
    recs = {r["id"]: r for r in fx["records"]}
    for q in fx["queries"]:
        named = [q.get("expected_first")] + q.get("expected_also", []) + q.get("expected_set", []) + q.get("never", [])
        for rid in [x for x in named if x]:
            check(rid in recs, f"FX-SEARCH-SET: {q['id']} names an unknown record {rid}")
        ws = "WS-A" if q["actor"].startswith("U-A") else "WS-B"
        allowed = [q.get("expected_first")] + q.get("expected_also", []) + q.get("expected_set", [])
        for rid in [x for x in allowed if x and x in recs]:
            check(recs[rid]["workspace"] == ws, f"FX-SEARCH-SET: {q['id']} returns {rid} from another household")
            check(recs[rid]["kind"] != "health record", f"FX-SEARCH-SET: {q['id']} returns a health record")
    nw = allfx["FX-NORTHWIND"]
    for q in fx["queries"]:
        if "expected_answer" in q:
            hits = resolve(nw["versions"], q["effective_at"], q["known_at"])
            check(len(hits) == 1 and hits[0]["value"] == q["expected_answer"], f"FX-SEARCH-SET: {q['id']} disagrees with FX-NORTHWIND")


def check_day(fx, allfx):
    label = {"overdue": "overdue", "due_today": "due_today", "waiting": "waiting_on_others", "approval": "approval_needed",
             "reminder": "active_reminders", "pending_writeback": "pending_writeback", "failure": "processing_failures"}
    scenes = {s["id"]: s for s in fx["scenes"]}
    for sid in ("DAY-02", "DAY-06", "DAY-07"):
        items, n = scenes[sid]["open_items"], scenes[sid]["counts"]
        for b, name in label.items():
            check(sum(b in i["buckets"] for i in items) == n[name], f"FX-DAY-0212 {sid}: {name}")
        union = {i["id"] for i in items if set(i["buckets"]) & {"overdue", "due_today", "waiting", "approval", "failure"}}
        check(len(union) == n["needs_attention"], f"FX-DAY-0212 {sid}: attention")
    check(scenes["DAY-07"]["counts"]["agenda_today"] == len(scenes["DAY-07"]["agenda_today"]), "FX-DAY-0212 DAY-07: agenda")
    seeded = next(x for x in allfx["FX-MORNING-SEED"]["scenes"] if x["id"] == "SEEDED")
    for sid in ("DAY-02", "DAY-06"):
        check(scenes[sid]["counts"]["agenda_today"] == len(seeded["agenda_today"]), f"FX-DAY-0212 {sid}: agenda")
    prop = allfx["FX-NORTHWIND"]["side_effects_expected"]["calendar_proposal"]["id"]
    for sid in ("DAY-06", "DAY-07"):
        check(prop in {i["id"] for i in scenes[sid]["open_items"]}, f"FX-DAY-0212 {sid}: the series proposal is listed")
        check(sum(i["id"] == "CLAIM-ACT-1" for i in scenes[sid]["open_items"]) == 1, f"FX-DAY-0212 {sid}: the follow-up is listed once")
    t = fx["supplementary_scenes"][0]["trip"]
    back = day(t["return"])
    check(date(back.year, back.month + 6, back.day).isoformat() == t["needed_until"], "FX-DAY-0212 DAY-T1: six months after the return")
    check((day(t["document_expiry"]) < day(t["needed_until"])) == t["passport_signal"], "FX-DAY-0212 DAY-T1: passport signal")


def check_meeting(fx, allfx):
    note = next(n for n in fx["notes"] if n["id"] == "NOTE-NW-0212")
    ids = {c["id"] for c in note["claims"]}
    for r in note["revisions"]:
        check(set(r["claims"]) <= ids, f"FX-MEETING: revision {r['rev']} names an unknown claim")
    states = {c["id"]: c["review"]["result"] for c in note["claims"]}
    check(states["CLAIM-DAY"] == "accepted" and states["CLAIM-ACT-2"] == "rejected" and states["CLAIM-ACT-1"] == "pending", "FX-MEETING: review states match FX-DAY-0212")
    nw = allfx["FX-NORTHWIND"]
    d1 = next(x for x in nw["decisions"] if x["id"] == "NW-D1") if isinstance(nw.get("decisions"), list) else None
    if d1 is not None:
        when = d1.get("at") or d1.get("decided_at") or d1.get("recorded_at")
        rev = next(c for c in note["claims"] if c["id"] == "CLAIM-DAY")["review"]["at"]
        check(when is None or ts(when) == ts(rev), "FX-MEETING: the review time equals NW-D1")
    check(len(fx["failure_modes"]) == 5, "FX-MEETING: five failure modes")
    rr, notes = fx["readable_range"], next(x for x in allfx["FX-TENANTS"]["sources"] if x["id"] == "SRC-A-NOTES")
    check(rr["provider_history_days"] == notes["history_window_days"], "FX-MEETING: one provider history limit")
    start = max(day(fx["binding"]["window"]["from"]), day(rr["as_of"]) - timedelta(days=rr["provider_history_days"]))
    check(start.isoformat() == rr["from"], "FX-MEETING: start of the readable range")
    check(sum(1 for n in fx["notes"] if not n["eligible"]) == 2, "FX-MEETING: two ineligible notes")


def check_parity(fx, allfx):
    cal = fx["review_calendar_2027"]
    check(all(day(x).weekday() == 6 for x in cal["weekly"]["march"]) and len(cal["weekly"]["march"]) == 4, "FX-PAA-PARITY: Sundays of March 2027")
    for i, x in enumerate(cal["monthly"]["dates"], start=1):
        dd = day(x)
        check(dd.month == i and dd.weekday() == 6 and dd.day <= 7, f"FX-PAA-PARITY: first Sunday of month {i}")
    check(cal["year_end"]["date"] == cal["monthly"]["dates"][0] and cal["missing_slips"]["date"] == cal["monthly"]["dates"][2], "FX-PAA-PARITY: January and March review dates")
    st = fx["statistics_expected"]["values"]
    check(st["vehicle_running_cost_2027-03"] == allfx["FX-FINVEH"]["expected"]["vehicle_running_cost_paid_and_verified"], "FX-PAA-PARITY: statistic equals FX-FINVEH")
    check(st["receivable_outstanding"] == allfx["FX-FINVEH"]["expected"]["receivable"]["outstanding"], "FX-PAA-PARITY: receivable equals FX-FINVEH")
    check(st["mail_items_2027-03-13"] == len(allfx["FX-MAIL"]["messages"]), "FX-PAA-PARITY: mail count equals FX-MAIL")
    check(sum(1 for r in fx["records_index"] if r["event"]) == 1, "FX-PAA-PARITY: one filing with a business event")
    check({c["end_state"] for c in fx["run"]["cases"]} == {"complete", "partial", "blocked", "failed"}, "FX-PAA-PARITY: four run end states")
    pm = fx["product_monitor_cases"]
    check(pm["limit_side"] == "lower", "FX-PAA-PARITY: side of the product limit")
    for r in pm["rows"]:
        exp = r["expected"]
        limit, band = r.get("limit", pm["limit"]), r.get("close_band", pm["close_band"])
        known = r["value"] is not None and r["value_verified"]
        change = dec(r["value"]) - dec(r["previous"]) if known and r["previous"] is not None else None
        distance = dec(r["value"]) - dec(limit) if known and limit is not None else None
        if distance is None:
            state = "unknown"
        elif distance <= 0:
            state = "reached"
        elif band is None:
            state = "close check not set"
        else:
            state = "close" if distance <= dec(band) else "clear"
        flag = {"close": "close to the limit", "reached": "limit reached"}.get(state)
        check((None if exp["change"] is None else dec(exp["change"])) == change, f"FX-PAA-PARITY: change of {r['id']}")
        check((None if exp["distance"] is None else dec(exp["distance"])) == distance, f"FX-PAA-PARITY: distance of {r['id']}")
        check(exp["state"] == state and exp["flag"] == flag, f"FX-PAA-PARITY: state and flag of {r['id']}")
    lp = fx["linked_product_cases"]
    for r in lp["rows"]:
        check(set(r["expected"]) == {x["key"] for x in lp["limits"]}, f"FX-PAA-PARITY: every limit of {r['id']} has a state")
        for lim in lp["limits"]:
            exp, v = r["expected"][lim["key"]], r["values"][lim["measured_on"]]
            distance = None if v is None else dec(v) - dec(lim["limit"]) if lim["side"] == "lower" else dec(lim["limit"]) - dec(v)
            state = "unknown" if distance is None else "reached" if distance <= 0 else "close" if distance <= dec(lim["close_band"]) else "clear"
            flag = {"close": "close to the limit", "reached": "limit reached"}.get(state)
            check((None if exp["distance"] is None else dec(exp["distance"])) == distance and exp["state"] == state and exp["flag"] == flag, f"FX-PAA-PARITY: {r['id']} against {lim['key']}")
    run = [r for r in pm["rows"] if r["id"] in pm["rows_that_follow_each_other"]]
    for a, b in zip(run, run[1:]):
        want = a["value"] if a["value"] is not None and a["value_verified"] else a["previous"]
        check(b["previous"] == want, f"FX-PAA-PARITY: previous of {b['id']}")
    check({r["expected"]["state"] for r in pm["rows"]} == {"clear", "close", "reached", "unknown", "close check not set"}, "FX-PAA-PARITY: every monitor state has a case")
    check({r["status"] for r in fx["live_rules"]} == {"active", "proposed", "paused"}, "FX-PAA-PARITY: three live rule states")


def check_counts(fx, allfx):
    want = {"FX-DUPLICATE": ("pairs", 10), "FX-SCOPE": ("items", 12), "FX-AMI": ("sections", 12), "FX-WIKI": ("subjects", 4)}
    key, n = want[fx["id"]]
    check(len(fx[key]) == n, f"{fx['id']}: {n} {key}")
    if fx["id"] == "FX-SCOPE":
        check(len(fx["accounts"]) == 4, "FX-SCOPE: four accounts")
    if fx["id"] == "FX-AMI":
        check(len(fx["events"]) == 10 and len(fx["population_fit"]["must_reject"]) == 5, "FX-AMI: ten events and five rejections")
    if fx["id"] == "FX-DUPLICATE":
        check(sum(1 for v in fx["expected"]["events_created"].values() if v == 2) == 1, "FX-DUPLICATE: one pair is two legitimate events")
    if fx["id"] == "FX-WIKI":
        dec_states = [x["state"] for x in fx["trip_page"]["decisions"]]
        check(sum(1 for x in dec_states if x == "current") == 1 and len(dec_states) == 2, "FX-WIKI: one current and one past trip decision")
        check(len(fx["identity_events"]) == 5, "FX-WIKI: five identity events")
        nw = allfx["FX-NORTHWIND"]
        for v in fx["views_of_ENT-NORTHWIND"]:
            eff = v.get("effective_at") or v["at"]
            known = v.get("known_at") or v.get("at") or "2027-12-31T00:00:00-05:00"
            hits = resolve(nw["versions"], eff, known)
            check(len(hits) == 1 and hits[0]["value"] == v["weekly_review_day"], f"FX-WIKI: view '{v['choice']}' disagrees with FX-NORTHWIND")


def check_urgent(fx, allfx):
    name, home = "FX-URGENT", allfx["FX-HOME-0412"]
    notices = {n["id"]: n for n in fx["notices"]}
    hidden = {r["id"] for r in home["variants"]["life_scope_without_health_scope"]["health_marked_rows"]}
    labels = {"overdue": "overdue", "due_today": "due_today", "waiting": "waiting_on_others", "approval": "approval_needed", "failure": "processing_failures"}
    base_order = [x.strip() for x in home["expected"]["order_of_needs_attention"].split(":")[1].split(",")]
    for n in notices.values():
        check((n["about"] is None) == (n["kind"] == "vehicle_safety"), f"{name}: {n['id']} names a person only for a health notice")
    for s in fx["scenes"]:
        exp, no_health = s["expected"], s["caller"] != "U-A1"
        items = [i for i in home["items"] if not (no_health and i["id"] in hidden)]
        sets = {label: {i["id"] for i in items if b in i["buckets"]} for b, label in labels.items()}
        seen = {"notices": [n for n in s["open_notices"] if not (no_health and notices[n]["area"] == "health")], "unfiled_lines": s["open_unfiled_lines"]}
        check(s["visible_to_the_caller"] == seen, f"{name} {s['id']}: what the caller may see")
        sets["due_today"] |= set(seen["notices"])
        sets["processing_failures"] |= set(seen["unfiled_lines"])
        union = set().union(*sets.values())
        for label, ids in sets.items():
            check(sorted(ids) == exp["sets"][label] and len(ids) == exp["counts"][label], f"{name} {s['id']}: {label}")
        check(sorted(union) == exp["sets"]["needs_attention"] and len(union) == exp["counts"]["needs_attention"] == exp["widget_attention"], f"{name} {s['id']}: attention on Home and the widget")
        first = sorted(sorted(seen["notices"]), key=lambda n: ts(notices[n]["recorded_at"]), reverse=True)
        check(exp["order_of_needs_attention"] == first + s["open_unfiled_lines"] + [x for x in base_order if x in {i["id"] for i in items}], f"{name} {s['id']}: order")
        check(exp["urgent_notices"] == (first or "left out") and exp["unfiled_urgent"] == (s["open_unfiled_lines"] or "left out"), f"{name} {s['id']}: groups")
    plain = home["variants"]["life_scope_without_health_scope"]["expected"]
    quiet = next(s for s in fx["scenes"] if s["id"] == "UR-4")["expected"]
    check(all(quiet["counts"][k] == plain["counts"][k] for k in quiet["counts"]) and quiet["order_of_needs_attention"] == [x.strip() for x in plain["order_of_needs_attention"].split(",")], f"{name}: UR-4 equals the variant without health access")
    other = next(s for s in fx["scenes"] if s["id"] == "UR-6")["expected"]
    line = fx["unfiled_line"]["id"]
    check(home["variants"]["life_scope_without_health_scope"]["caller"]["kind"].endswith(fx["unfiled_line"]["source_owner"]), f"{name}: the caller of UR-6 is a connection of the owner of the source")
    check(other["order_of_needs_attention"] == [line] + quiet["order_of_needs_attention"] and other["urgent_notices"] == quiet["urgent_notices"]
          and {k: v - quiet["counts"][k] for k, v in other["counts"].items() if v != quiet["counts"][k]} == {"needs_attention": 1, "processing_failures": 1}, f"{name}: UR-6 differs from UR-4 by the line only")
    check(fx["another_account"]["caller"] != fx["unfiled_line"]["source_owner"], f"{name}: another account")
    reasons = {r["reason"]: r["settles"] for r in fx["unfiled_line_closed_by"]["a_person"]}
    used = set()
    for c in fx["line_cases"]:
        lines, notice = [{"open": True, "settled": False}], None
        for e in c["events"]:
            if e["do"] == "file" and e["with_mark"]:
                notice = "open"
                for x in lines:
                    x.update(open=False, settled=True)
            elif e["do"] == "cannot_be_filed":
                for x in lines:
                    x.update(open=False, settled=True)
                lines.append({"open": True, "settled": False})
            elif e["do"] == "close_line" and e["by"] == "owner of the source":
                used.add(e["reason"])
                lines[-1].update(open=False, settled=reasons[e["reason"]])
            elif e["do"] == "close_notice":
                notice = e["state"]
        why = (["notice_open"] if notice == "open" else []) + (["notice_handled"] if notice == "contact_recorded" else []) + ([] if all(x["settled"] for x in lines) else ["filing_not_complete"])
        want = {"open_lines": sum(x["open"] for x in lines), "unsettled_lines": sum(not x["settled"] for x in lines), "open_notices": int(notice == "open"), "nothing_was_marked_urgent_may_be_said": not why, "reasons": why}
        check(c["expected"] == want, f"{name}: line case {c['id']}")
    check(used == set(reasons), f"{name}: every closing reason has a line case")
    for c in fx["raising_cases"]:
        i, own = c["input"], c["kind"] == "reported_symptom"
        mark = i["source_carries_the_mark"] or (own and i["route"] == "signed-in screen")
        if mark and not own and not i["locator_given"]:
            want = ("INVALID", False, False)
        elif mark and not (i["person_established"] and i["caller_has_the_write_right"]):
            want = ("HELD", False, True)
        else:
            want = ("HELD" if i["rest_of_the_finding_held"] else "COMMITTED", mark, False)
        e = c["expected"]
        check((e["submission"], e["notice_raised"], e["unfiled_line"]) == want, f"{name}: raising case {c['id']}")
    by_kind = fx["closing_states_by_kind"]
    check(set(by_kind) == {c["kind"] for c in fx["raising_cases"]}, f"{name}: every kind has a raising case and closing states")
    for c in fx["closing_cases"]:
        ok = c["state_asked"] in by_kind[c["kind"]] and c["by"] == "person with read and write" and (c["state_asked"] != "confirmed" or c["dated_confirmation"] is not None)
        check(c["accepted"] == ok, f"{name}: closing case {c['id']}")
    raised, current = [], None
    states = {}
    for step in fx["one_notice_over_time"]:
        if step["action"] == "mark" and step["revision"] not in raised:
            if current is not None:
                states[current] = "replaced"
            current = step["revision"]
            raised.append(current)
            states[current] = "open"
        elif step["action"] == "close" and step["by"] == "person" and current is not None:
            states[current], current = step["closing_state"], None
        e = step["expected"]
        check((e["open_notices"], e["notices_ever_raised"], e["state_of_the_first"]) == (int(current is not None), len(raised), states[raised[0]]), f"{name}: step {step['id']}")


def check_field_state(fx, allfx):
    name, got = "FX-FIELD-STATE", {}
    for c in fx["cases"]:
        recs, exp, st = c["records"], c["expected"], c["statement"]
        current = [r for r in recs if r["state"] == "current"]
        lost = [r for r in recs if r["state"] == "source_unavailable"]
        without = [r for r in recs if r["state"] != "current" and not r.get("replacement_is_current")]
        applies = {
            "left_out": c["left_out_by_the_person"],
            "recorded": bool(current),
            "recorded_as_none": bool(st) and not current and not lost and all(day(r["recorded_on"]) <= day(st["stated_on"]) for r in without),
            "no_current_value": bool(without) and not current,
            "not_available": bool(c["unavailable_sources"]),
            "not_recorded": True}
        state = next(k for k in fx["order_of_states"] if applies[k])
        got[c["id"]] = state
        check(exp["state"] == state, f"{name}: state of {c['id']} is {state}")
        if state == "left_out":
            check(set(exp) == {"state"}, f"{name}: {c['id']} gives no number")
            continue
        out = [r for r in current if r.get("left_out")]
        reasons = {}
        for r in without:
            reasons[r["state"]] = reasons.get(r["state"], 0) + 1
        check(exp["rows_shown"] == len(current) - len(out) and exp["rows_left_out"] == len(out), f"{name}: rows of {c['id']}")
        check(exp["without_current_value"] == reasons, f"{name}: rows without a current value in {c['id']}")
        check(exp["complete"] == (not lost and not c["unavailable_sources"]) and exp["unavailable_sources"] == c["unavailable_sources"], f"{name}: completeness of {c['id']}")
    check(set(got.values()) == set(fx["order_of_states"]) and len(got) == 14, f"{name}: every state has a case")
    card = fx["emergency_card"]
    check(all(f["state"] == got[f["case"]] for f in card["fields"] if "case" in f), f"{name}: card fields follow their cases")
    check(card["fields_not_complete"] == ["conditions"], f"{name}: the one card list that is not complete")


def check_entry_switches(es):
    """BRD KNOW-08. Waits unless the switch of this account, client and kind is on and nothing protected is touched."""
    check(es["kinds_with_a_switch"] == ["fact", "date", "open_item"] == list(es["start"]) and not any(es["start"].values()), "FX-CLIENT-ALLOW switches: three kinds, all off at the start")
    check(es["always_wait"] == ["health", "money", "completion", "rules", "calendar"], "FX-CLIENT-ALLOW switches: what always waits")
    at_once = {}
    for e in es["entries"]:
        on = es["set_by_" + e["account"]].get(e["client"], es["start"]).get(e["kind"], False)
        held = e["touches"] or e.get("differs_from_a_verified_fact") or e.get("resembles_a_record")
        check(e["expected"] == ("counts_at_once" if on and not held else "waits"), f"FX-CLIENT-ALLOW switches: {e['id']}")
        if e["expected"] == "counts_at_once":
            at_once.setdefault(e["client"], []).append(e["id"])
    check({t for e in es["entries"] for t in e["touches"]} == set(es["always_wait"]), "FX-CLIENT-ALLOW switches: every protected area has a case")
    check(es["changes"][1]["stay_recorded"] == at_once["assistant A"], "FX-CLIENT-ALLOW switches: turning off keeps what counted")
    check([e["id"] for e in es["entries"] + es["changes"]] == [f"ES-{n}" for n in range(1, 17)], "FX-CLIENT-ALLOW switches: sixteen cases")


def check_client_allow(fx, allfx):
    check_entry_switches(fx["entry_switches"])
    name, rq = "FX-CLIENT-ALLOW", fx["request"]
    health = {"aidar.health.read", "aidar.health.write", "aidar.review"}
    held = set(fx["health_rights_held_by_the_account"])
    check((ts(rq["ends_at"]) - ts(rq["opened_at"])).total_seconds() == 60 * fx["minutes_until_the_request_ends"], f"{name}: length of the request")
    page = fx["page_expected"]
    check([r["scope"] for r in page["area_rows"]] == [s for s in rq["asked"] if s not in health], f"{name}: one row per area that was asked for")
    check(all(r["switch"] == "off" for r in page["health_switches"]) and {r["person"] for r in page["health_switches"]} == held == set(page["health_people_listed"]), f"{name}: health switches")
    check(not held & set(page["not_listed_and_not_hinted"]), f"{name}: people who are not listed")
    done = {}
    for a in fx["answers"]:
        earlier = done.get(a.get("earlier_answer"))
        picks = {(h["person"], h["scope"]) for h in a["chosen_health"]}
        grant = (["aidar.context"] + [s for s in a["chosen"] if s != "aidar.context"], a["chosen_health"])
        nothing = ([], [])
        if a.get("sent_with") == "client token":
            want = ("DENIED",) + nothing
        elif earlier:
            want = ("allowed, the first answer is returned",) + earlier if a["same_key"] else ("INVALID, request_answered",) + nothing
        elif ts(a["answered_at"]) >= ts(rq["ends_at"]):
            want = ("INVALID, request_ended",) + nothing
        elif a["answer"] == "refuse":
            want = ("refused",) + nothing
        elif any(p not in held for p, _ in picks):
            want = ("DENIED",) + nothing
        elif not (set(a["chosen"]) | {s for _, s in picks}) <= set(rq["asked"]):
            want = ("INVALID, wider than the request",) + nothing
        elif any(s == "aidar.review" and (p, "aidar.health.read") not in picks for p, s in picks):
            want = ("INVALID, review needs read",) + nothing
        else:
            want = ("allowed",) + grant
            done[a["id"]] = grant
        e = a["expected"]
        check((e["outcome"], e["granted"], e["granted_health"]) == want, f"{name}: answer {a['id']}")
    m = fx["more_access"]
    added = [s for s in m["asked"] if s not in m["present"]]
    check(m["expected"]["rows_with_a_switch"] == added and m["expected"]["after_keep_as_it_is"] == m["present"], f"{name}: only additions have a switch")
    check(m["expected"]["after_allowing_new_records_only"] == m["present"] + added[:1], f"{name}: one addition allowed")
    clients = {}
    for c in fx["client_identity"]:
        e = clients[c["id"]] = c["expected"]
        device, listed = c["receiving_host"] in ("localhost", "127.0.0.1", "[::1]"), c["identified_by"] in ("registered", "metadata_document")
        check(e == {"name_checked": c["identified_by"] == "registered", "address_checked": listed, "only_this_device": device,
                    "mark": "device_only" if device else "verified" if listed else "not_checked", "may_carry_over": listed and not device}, f"{name}: identity {c['id']}")
    own = clients[m["client"]]
    check(m["may_carry_over"] and own["may_carry_over"] and all(rq[k] == own[k] for k in ("name_checked", "address_checked", "only_this_device", "mark")), f"{name}: Assistant A is the client of CI-02")
    for t in fx["receiving_addresses"]:
        good = re.fullmatch(r"(https://[^/#@]+|http://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?)(/[^#]*)?", t["address"]) is not None
        check(t["request_opened"] == (good and t["stands_in_the_list_of_the_client"]), f"{name}: receiving address {t['id']}")
    for r in fx["more_access_without_carry_over"]:
        e = r["expected"]
        check(not r["may_carry_over"] and not clients[r["client"]]["may_carry_over"], f"{name}: {r['id']} carries nothing over")
        check(e["rows_with_a_switch"] == r["asked"][1:] and e["the_new_access"] == r["chosen"] and set(r["chosen"]) <= set(r["asked"]) and e["the_present_access_afterwards"] == e["after_refuse"] == r["present"], f"{name}: {r['id']} leaves the present access alone")


LIST_ENTRY = re.compile(r"(google):([A-Za-z0-9_-]{1,255})|(microsoft):([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}):([A-Za-z0-9_-]{1,255})")


def read_access_list(text):
    """BRD ID-07. Returns the valid entries and the number of malformed ones. Nothing but a valid entry lets anybody in."""
    valid, bad = [], 0
    for part in re.split(r"[\n,;]", text or ""):
        part = part.strip()
        if not part:
            continue
        m = LIST_ENTRY.fullmatch(part)
        if not m:
            bad += 1
        elif m.group(1):
            valid.append(("google", None, m.group(2)))
        else:
            valid.append(("microsoft", m.group(4).lower(), m.group(5)))
    return valid, bad


def check_tenants(fx, allfx):
    al = fx["access_list"]
    valid, bad = read_access_list(al["list"])
    check(len(valid) == al["valid_entries"] and bad == al["malformed_entries"], "FX-TENANTS access list: number of entries")
    signs = {p["id"]: p["sign_in"] for p in fx["people"]}
    for c in al["sign_ins"]:
        key = (c["provider"], c["tenant"].lower() if "tenant" in c else None, c["subject"])
        check((key in valid) == c["admitted"], f"FX-TENANTS access list: {c['id']}")
        if c["admitted"]:
            check(signs[c["who"]] == c["provider"], f"FX-TENANTS access list: provider of {c['id']}")
    check(sum(c["admitted"] for c in al["sign_ins"]) == len(valid), "FX-TENANTS access list: every valid entry is used once")
    for c in al["closed_lists"]:
        check(len(read_access_list(c["list"])[0]) == al["closed_lists_admit"] == 0, f"FX-TENANTS closed list: {c['case']}")
    sn = fx["client_secret_notice"]
    end = date.fromisoformat(sn["ends_on"])
    for c in sn["cases"]:
        left = (end - date.fromisoformat(c["today"])).days
        want = "ended" if left < 0 else "needs attention" if left <= sn["attention_from_days"] else "line" if left <= sn["line_from_days"] else "none"
        check(left == c["days_left"] and want == c["shown"], f"FX-TENANTS secret notice on {c['today']}")
    check(sn["attention_from_days"] >= 30, "FX-TENANTS secret notice: at least 30 days before (BRD ID-08)")


def press_state(c, lim):
    """State of one press on a mail button, a number of minutes after it."""
    at, claimed, done = c["state_at"], c.get("claimed_after"), c.get("reported_after")
    if c["start_answer"] in ("refused", "limited", "unavailable"):
        return "not_started"
    if claimed is not None and claimed <= at:
        if done is not None and done <= at:
            return "done_with_gaps" if c["waiting_messages"] > lim["messages_a_run"] else "done"
        return "not_finished" if at >= claimed + lim["run_minutes"] else "reading"
    if c["start_answer"] == "unknown":
        return "uncertain"
    return "not_begun" if at >= lim["not_begun_after_minutes"] else "asked"


def check_mail_buttons(fx, allfx):
    mb, lim = fx["mail_buttons"], fx["mail_buttons"]["limits"]
    owner = {w["id"]: w["owner"] for w in allfx["FX-TENANTS"]["workspaces"]}
    shown = {u: set() for u in mb["shown"]}
    for src in allfx["FX-TENANTS"]["sources"]:
        if src["kind"] == "mail":
            shown[owner[src["workspace"]]].add("google" if "GMAIL" in src["id"] else "microsoft")
    check({u: sorted(v) for u, v in shown.items()} == mb["shown"], "FX-MAIL buttons: shown to the owner of a mail connection only")
    for c in mb["presses"]:
        check(press_state(c, lim) == c["state"], f"FX-MAIL buttons: state of {c['id']}")
        check(c["requests"] == 1 and c["starts"] == 1, f"FX-MAIL buttons: one request and one start for {c['id']}")
        if "read" in c:
            check(c["read"] == min(c["waiting_messages"], lim["messages_a_run"]) and c["more"] == (c["waiting_messages"] > c["read"]), f"FX-MAIL buttons: messages of {c['id']}")
    check({c["state"] for c in mb["presses"]} == {"asked", "not_begun", "reading", "done", "done_with_gaps", "not_finished", "not_started", "uncertain"}, "FX-MAIL buttons: every state appears")
    check(all(c["requests"] == c["starts"] == 0 for c in mb["without_a_request"]), "FX-MAIL buttons: nothing is started without a request")
    gm = mb["with_the_ordinary_reading"][0]
    told = {n["for"] for n in fx["gmail_notifications"] if n["times"] > 0}
    every = {n["for"] for n in fx["gmail_notifications"]}
    check(set(gm["already_held"]) == told and set(gm["reads"]) == every and gm["new_records"] == len(every - told), "FX-MAIL buttons: a message counts once")
    sl = mb["with_the_ordinary_reading"][1]
    check(sl["slots_missed_before"] == sl["slots_missed_after"] == sum("does not fire" in f["at"] for f in fx["outlook_slots"]["firings_on_2027-03-13"]), "FX-MAIL buttons: a press is no slot")
    ids = [c["id"] for k in ("presses", "without_a_request", "with_the_ordinary_reading", "never") for c in mb[k]]
    check(ids == [f"MB-{n}" for n in range(1, 15)], "FX-MAIL buttons: fourteen cases")


EXTRA_CHECKS = {
    "FX-TENANTS": check_tenants,
    "FX-FINVEH": check_finveh, "FX-DATES": check_dates, "FX-HEALTH-CALC": check_health_calc, "FX-OPH-INTAKE": check_oph_intake,
    "FX-TWO-CLOCK-CONFLICT": check_two_clock, "FX-AHL": check_ahl, "FX-MAIL": check_mail, "FX-FAMILY": check_family,
    "FX-SEARCH-SET": check_search, "FX-MEETING": check_meeting, "FX-DAY-0212": check_day, "FX-PAA-PARITY": check_parity,
    "FX-DUPLICATE": check_counts, "FX-SCOPE": check_counts, "FX-AMI": check_counts, "FX-WIKI": check_counts,
    "FX-URGENT": check_urgent, "FX-FIELD-STATE": check_field_state, "FX-CLIENT-ALLOW": check_client_allow,
}


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT
    doc = json.load(open(path, encoding="utf-8"))
    fx = by_id(doc)
    check_ids(doc)
    check_home(fx["FX-HOME-0412"])
    check_northwind(fx["FX-NORTHWIND"])
    check_morning(fx["FX-MORNING-SEED"])
    check_exam(fx["FX-EXAM"])
    check_renewal(fx["FX-RENEWAL"])
    for name, fn in EXTRA_CHECKS.items():
        if name in fx:
            fn(fx[name], fx)
    print(f"fixtures: {len(doc['fixtures'])}  checks: {checks}  failures: {len(failures)}")
    for f in failures:
        print("FAIL:", f)
    print("Definition self-check only. Acceptance status of every case remains NOT_RUN.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
