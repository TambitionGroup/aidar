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
import sys
from datetime import date, datetime, timedelta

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
    for i in items:
        if "due_date" in i and "due_today" in i["buckets"]:
            check(i["due_date"] == as_of.date().isoformat(), f"FX-HOME-0412: {i['id']} due date must be today")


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


def check_ids(doc):
    ids = [f["id"] for f in doc["fixtures"]]
    check(len(ids) == len(set(ids)), "duplicate fixture IDs")
    check([i["id"] for i in doc["index"]] == ids, "index does not match fixtures")
    for f in doc["fixtures"]:
        check(f["detail_level"] in ("EXACT", "OUTLINE"), f"{f['id']}: detail level")
        for t in f.get("used_by", {}).get("tests", []):
            n = int(t.split("-")[1])
            active = (1 <= n <= 64) or n in (66, 68, 69, 70, 71, 72, 76, 77, 78) or (82 <= n <= 91)
            check(t.startswith("AT-") and active, f"{f['id']}: {t} is not an active acceptance case")
    check(doc["execution_status"] == "NOT_RUN", "execution status must be NOT_RUN")


EXTRA_CHECKS = {}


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
            fn(fx[name])
    print(f"fixtures: {len(doc['fixtures'])}  checks: {checks}  failures: {len(failures)}")
    for f in failures:
        print("FAIL:", f)
    print("Definition self-check only. Acceptance status of every case remains NOT_RUN.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
