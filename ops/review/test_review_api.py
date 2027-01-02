# SPDX-License-Identifier: Apache-2.0
# Adapted from tests/test_review_api.py of TaxFinanceAI (Copyright 2026 the TaxFinanceAI authors, Apache-2.0).
"""One review round by the Claude API (review_api.py), with synthetic text and a stand-in for the API."""
import json
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace as NS

import pytest
import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import review_api as ra  # noqa: E402

REPO, A, B, C = "Example/repo", "a" * 40, "b" * 40, "c" * 40
SONNET = "claude-sonnet-5-6"
USAGE = NS(input_tokens=10, cache_creation_input_tokens=None, cache_read_input_tokens=5, output_tokens=7)
LATER = {"since": B, "findings": "wrong date"}


def req(**more):
    return {"pr": 5, "step": "pa-02-d", "commit": A, "round": 1, "since": "", "findings": "", "brief": "", "mode": "review",
            "model": SONNET, "effort": "high", "paths": [], "also": [], "actor": "owner", "carried": 0, **more}


def pull(**more):
    return {"state": "open", "head": {"sha": A, "repo": {"full_name": "example/Repo"}}, **more}


def mark(n, blocking, complete="yes", who=ra.BOT, step="pa-02-d", commit=B):
    return {"user": {"login": who},
            "body": f"<!-- api-review step={step} round={n} commit={commit} complete={complete} blocking={blocking} -->\ntext"}


# 1. The request

@pytest.mark.parametrize("more, p, comments, words", [
    ({"commit": "abc"}, {}, [], "full commit SHA"),
    ({"commit": ""}, {}, [], "full commit SHA"),
    ({"since": "main"}, {}, [], "full commit SHA"),
    ({"step": "PA 02"}, {}, [], "name of a step"),
    ({"model": "claude-fable-5-2"}, {}, [], "not allowed"),
    ({"effort": "max"}, {}, [], "not allowed"),
    ({}, {"state": "closed"}, [], "not open"),
    ({}, {"head": {"sha": A, "repo": {"full_name": "other/repo"}}}, [], "another repository"),
    ({}, {"head": {"sha": A, "repo": None}}, [], "another repository"),
    ({"round": 0}, {}, [], "at most 3"),
    ({"round": 4, **LATER}, {}, [mark(3, 1)], "at most 3"),
    ({"findings": "x"}, {}, [], "round 1 takes no"),
    ({"round": 2}, {}, [], "need the last reviewed commit"),
    ({"round": 2, "since": B}, {}, [], "need the last reviewed commit"),
    ({"round": 2, "since": B, "findings": " \n "}, {}, [], "need the last reviewed commit"),
    ({}, {}, [mark(1, 2)], "already complete"),
    ({"round": 2, **LATER}, {}, [mark(3, 1)], "already complete"),
    ({"round": 2, **LATER}, {}, [mark(1, 0)], "review has ended"),
    ({"round": 3, **LATER}, {}, [mark(1, 2), mark(2, 0)], "review has ended"),
    ({"round": 2, **LATER}, {}, [mark(1, 2, commit=C)], "round before reviewed c+"),
    ({"round": 2, **LATER}, {}, [mark(1, 2)], "left 2 blocking findings open, and 1 is named"),
    ({"round": 3, "since": B, "findings": "one\n\ntwo"}, {}, [mark(1, 1), mark(2, 3)], "left 3 blocking findings open, and 2 are named"),
    ({"round": 2, **LATER}, {}, [mark(1, 0, "no")], "round 1 of this step is incomplete"),
    ({"round": 3, **LATER}, {}, [mark(1, 2), mark(2, 1, "no")], "round 2 of this step is incomplete"),
])
def test_a_request_that_breaks_a_rule_is_refused(more, p, comments, words):
    with pytest.raises(ra.Refused, match=words):
        ra.check(req(**more), pull(**p), comments, REPO)


def test_a_request_within_the_rules_is_taken():
    ra.check(req(), pull(), [], REPO)
    ra.check(req(since=B), pull(), [], REPO)                                    # a step that begins inside the pull request
    ra.check(req(), pull(), [mark(1, 0, "no")], REPO)                           # an incomplete round is repeated
    ra.check(req(), pull(), [mark(1, 0, who="someone")], REPO)                  # only the mark of the workflow counts
    ra.check(req(), pull(), [mark(3, 1, step="pa-02-c")], REPO)                 # each step has its own rounds
    ra.check(req(round=2, since=B, findings="one\ntwo"), pull(), [mark(1, 2)], REPO)    # every open finding is named
    ra.check(req(round=3, **LATER), pull(), [mark(1, 2)], REPO)                 # round 2 was done on another route
    ra.check(req(round=2, **LATER), pull(), [], REPO)                           # round 1 was done by Codex
    ra.check(req(round=3, **LATER), pull(), [mark(1, 2, commit=C), mark(2, 1)], REPO)
    ra.check(req(round=3, **LATER), pull(), [mark(1, 2, commit=C)], REPO)       # round 2 was done in a Claude thread


# 2. The change

@pytest.fixture
def repo(tmp_path):
    def git(*args):
        return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", *args], cwd=tmp_path,
                              check=True, capture_output=True, text=True).stdout.strip()

    def commit(files):
        for name, text in files.items():
            (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
            (tmp_path / name).write_bytes(text if isinstance(text, bytes) else text.encode())
        git("add", "-A")
        git("commit", "-qm", "x")
        return git("rev-parse", "HEAD")

    git("init", "-q")
    return tmp_path, commit


DOCUMENTS, GENERATED = ra.SKIP


def test_the_change_is_numbered_and_sorted_out(repo):
    root, commit = repo
    base = commit({"ops/db/a.sql": "one\ntwo\nthree\n", "docs/n.md": "x\n"})
    head = commit({"ops/db/a.sql": "one\n2\x0ctwo\nthree\nfour", "docs/n.md": "y\n", "package-lock.json": "{}\n",
                   "logo.png": b"\0\1", "apps/web/new [1].ts": "a\n"})
    files, left = ra.changes(base, head, root=root)
    assert dict(files) == {
        "ops/db/a.sql": ["@@ -1,3 +1,4 @@", "     1  one", "       -two", "     2 +2\x0ctwo", "     3  three", "     4 +four"],
        "apps/web/new [1].ts": ["new file mode 100644", "@@ -0,0 +1 @@", "     1 +a"]}
    assert left == {DOCUMENTS: 1, GENERATED: 1, "binary files": 1}


def test_named_paths_review_only_these_files_and_documents_too(repo):
    root, commit = repo
    base = commit({"docs/rc9/design.md": "x\n", "a.ts": "1\n"})
    head = commit({"docs/rc9/design.md": "y\n", "a.ts": "2\n"})
    files, left = ra.changes(base, head, ["docs/rc9/*"], root=root)
    assert [path for path, _ in files] == ["docs/rc9/design.md"] and left == {"changed files outside the named paths": 1}
    with pytest.raises(ra.Refused, match="no changed file for the entry b.ts"):
        ra.changes(base, head, ["a.ts", "b.ts"], root=root)


def test_further_files_come_whole(repo):
    root, commit = repo
    long = [str(n) for n in range(100)]
    base = commit({"long.ts": "\n".join(long) + "\n", "caller.ts": "call\n", "gone.ts": "g\n", "logo.png": b"\0"})
    (root / "gone.ts").unlink()
    head = commit({"long.ts": "\n".join([*long[:99], "new"]) + "\n"})
    short = dict(ra.changes(base, head, root=root)[0])
    files, left = ra.changes(base, head, also=["long.ts", "caller.ts", "gone.ts", "logo.png"], root=root)
    files = dict(files)
    assert set(short) == {"long.ts", "gone.ts"} and len(short["long.ts"]) < 30
    assert files["long.ts"][1] == "     1  0" and files["long.ts"][-1] == "   100 +new"
    assert files["caller.ts"] == ["not changed, for reference", "     1  call"] and "       -g" in files["gone.ts"]
    assert left == {"binary files": 1}
    with pytest.raises(ra.Refused, match="no file for the entry none.ts"):
        ra.changes(base, head, also=["none.ts"], root=root)


def test_a_range_without_anything_to_review_is_refused(repo):
    root, commit = repo
    base = commit({"docs/n.md": "x\n", "a.ts": "1\n"})
    head = commit({"docs/n.md": "y\n"})
    for end, also, words in ((head, [], "left out by rule"), (head, ["a.ts"], "left out by rule"), (base, [], "nothing has changed")):
        with pytest.raises(ra.Refused, match=words):
            ra.changes(base, end, also=also, root=root)


@pytest.mark.parametrize("path, left_out", [
    ("apps/api/src/worker.ts", False), ("ops/review/review_prompt.md", False), (".github/workflows/full.yml", False),
    ("ops/db/migrations/0077_x.sql", False), ("apps/web/src/home.test.ts", False), ("docs/rc8/b.md", True),
    ("packages/contracts/generated/openapi.json", True), ("AGENTS.md", True), ("ops/review/requirements.lock", True)])
def test_what_is_left_out(path, left_out):
    assert bool(ra.skipped(path)) == left_out


def test_parts_hold_everything_and_a_long_file_overlaps():
    lines = [f"{n:6} +line" for n in range(200)]
    parts = ra.split([("a", ["x"]), ("b", ["y"]), ("long", lines), ("c", ["z"])], limit=1000)
    assert parts[0]["files"][:2] == ["a", "b"]
    assert all(line in "".join(p["text"] for p in parts) for line in lines)
    assert all(len(p["text"]) < 1100 for p in parts)
    titles = [f for p in parts for f in p["files"] if f.startswith("long")]
    assert titles[0] == f"long (piece 1 of {len(titles)})" and len(titles) > 1 and ra.bare(titles[0]) == "long"
    assert ra.split([("one", ["x" * 5000])], limit=1000)[0]["files"] == ["one"]     # one line above the limit still ends


# 3. The API

class Errors:
    """The error classes of the client, as the tool uses them."""
    class AnthropicError(Exception):
        pass

    class APIError(AnthropicError):
        pass

    class APIConnectionError(APIError):
        pass

    class APIStatusError(APIError):
        def __init__(self, status):
            super().__init__(f"status {status}")
            self.status_code, self.type = status, "some_error"


def message(*names, stop="end_turn", model=SONNET, findings=(), previous=()):
    text = json.dumps({"files_read": list(names), "findings": list(findings), "previous": list(previous)})
    return NS(model=model, stop_reason=stop, usage=USAGE, content=[NS(type="thinking"), NS(type="text", text=text)])


class Client:
    """Gives the prepared answers of each part, the last one again and again; else the part is read and has no finding."""
    def __init__(self, answers):
        self.answers, self.calls, self.messages = {k: list(v) for k, v in answers.items()}, [], self

    def stream(self, max_tokens, **body):
        n = int(body["messages"][0]["content"][1]["text"].split('"')[1])
        self.calls.append(n)
        queue = self.answers.get(n, [message(f"=== f{n}")])
        answer = queue.pop(0) if len(queue) > 1 else queue[0]

        class Stream:
            def __enter__(self):
                if isinstance(answer, Exception):
                    raise answer
                return NS(get_final_message=lambda: answer)

            def __exit__(self, *_):
                return False
        return Stream()


@pytest.fixture
def run(monkeypatch):
    monkeypatch.setitem(sys.modules, "anthropic", Errors)

    def go(answers, parts=3):
        client = Client(answers)
        return client, ra.review(client, req(), [{"files": [f"f{n}"], "text": "x\n"} for n in range(1, parts + 1)], "")
    return go


def test_each_part_gets_one_answer(run):
    client, results = run({})
    assert sorted(client.calls) == [1, 2, 3] and [r["part"] for r in results] == [1, 2, 3]
    assert all(r["answer"] and r["models"] == [SONNET] and not r["unread"] for r in results)
    assert results[0]["usage"] == [{"input_tokens": 10, "cache_creation_input_tokens": 0, "cache_read_input_tokens": 5, "output_tokens": 7}]


def test_a_part_counts_only_when_its_files_were_read(run):
    client, results = run({2: [message(), message("f2")], 3: [message("f9")]})
    assert sorted(client.calls) == [1, 2, 2, 3, 3] and [r["unread"] for r in results] == [[], [], ["f3"]]
    assert len(results[1]["usage"]) == 2
    assert not ra.summarize(req(), results, lambda p: "")["complete"] and ra.summarize(req(), results[:2], lambda p: "")["complete"]


@pytest.mark.parametrize("status", [400, 401, 402, 403])
def test_no_credit_or_no_access_stops_the_rest(run, status):
    client, results = run({1: [Errors.APIStatusError(status)]})
    assert client.calls == [1]
    assert results[0]["reason"] == f"API error {status} some_error" and not any(r["answer"] for r in results)
    assert "not sent" in results[2]["reason"]


def test_a_refused_sign_in_stops_the_rest(run):
    client, results = run({1: [Errors.AnthropicError("no")]})
    assert client.calls == [1] and not any(r["answer"] for r in results)


def test_an_error_of_one_part_leaves_the_others(run):
    client, results = run({2: [Errors.APIStatusError(529)]})
    assert client.calls.count(2) == 2 and [bool(r["answer"]) for r in results] == [True, False, True]


@pytest.mark.parametrize("answers, tries, reason", [
    ([message(stop="schema_enforcement_failed"), message("f1")], 2, ""),
    ([Errors.APIConnectionError(), message("f1")], 2, ""),
    ([message(stop="schema_enforcement_failed")], 4, "stopped: schema_enforcement_failed"),
    ([message(stop="refusal")], 1, "stopped: refusal"),
    ([message(stop="max_tokens")], 1, "stopped: max_tokens"),
    ([message(model="another-model")], 1, "answered by another model (another-model)"),
    ([message(), Errors.APIStatusError(402)], 2, "API error 402 some_error")])
def test_an_answer_that_cannot_be_used_is_never_a_pass(run, answers, tries, reason):
    client, results = run({1: answers}, parts=1)
    assert client.calls == [1] * min(tries, 2) and results[0]["reason"] == reason
    assert ra.summarize(req(), results, lambda p: "")["complete"] == (not reason)


@pytest.mark.parametrize("repeat, complete", [
    (message("f1"), "yes"), (message(), "no"), (message(stop="refusal"), "no"), (Errors.APIStatusError(402), "no")])
def test_a_repeat_never_removes_what_the_first_answer_found(run, repeat, complete):
    _, results = run({1: [message(findings=[finding("security", title="Open door")]), repeat]}, parts=1)
    body = comment(req(), results)
    m = ra.MARK.match(body)
    assert (m["complete"], m["open"]) == (complete, "1") and "Open door" in body and "**PASSED" not in body
    assert ("Part 1, not named as read" in body) == (complete == "no")


def test_a_repeat_never_closes_an_earlier_finding_that_the_first_answer_left_open(run):
    _, results = run({1: [message(previous=[said(1, "not_corrected")]), message("f1", previous=[said(1, "corrected")])]}, parts=1)
    m = ra.MARK.match(comment(req(round=2, **LATER), results))
    assert (m["complete"], m["open"]) == ("yes", "1")


def test_the_request_names_the_model_and_shares_its_first_block():
    parts = [{"files": ["a"], "text": "A\n"}, {"files": ["b"], "text": "B\n"}]
    one, two = (ra.request(req(round=2, effort="xhigh", **LATER), parts, i, "the contract") for i in (0, 1))
    assert one["model"] == SONNET and one["output_config"]["effort"] == "xhigh" and "fallbacks" not in one
    assert one["system"] == two["system"] and one["messages"][0]["content"][0] == two["messages"][0]["content"][0]
    first, second = (c["text"] for c in two["messages"][0]["content"])
    assert "1. wrong date" in first and "the contract" in first and "B\n" in second and "A\n" not in second


def test_the_locked_client_has_what_the_tool_uses():
    anthropic = pytest.importorskip("anthropic")
    import inspect

    from anthropic.lib.credentials import WorkloadIdentityCredentials
    fields = {"system", "thinking", "output_config", "messages", "model"}
    for name in ("stream", "count_tokens"):
        assert fields <= set(inspect.signature(getattr(anthropic.Anthropic.messages.func(anthropic.Anthropic(api_key="x")), name)).parameters)
    assert {"identity_token_provider", *(n.removeprefix("ANTHROPIC_").lower() for n in ra.IDS)} <= set(
        inspect.signature(WorkloadIdentityCredentials).parameters)
    assert "credentials" in inspect.signature(anthropic.Anthropic).parameters


# 4. The result

def finding(kind="wrong_result", quote="x = 1", **more):
    return {"kind": kind, "file": "a.ts", "line": 3, "quote": quote, "title": "T", "problem": "P", "example": "E", "correction": "C", **more}


def result(findings=(), previous=(), part=1, answer=True, unread=()):
    return {"part": part, "files": ["a.ts"], "reason": "" if answer else "API error 402 x", "models": [SONNET], "unread": list(unread),
            "usage": [dict.fromkeys(ra.USAGE, 1)], "answer": {"findings": list(findings), "previous": list(previous)} if answer else None}


def said(number, status):
    return {"number": number, "status": status, "reason": "R"}


def test_only_the_three_kinds_block_and_a_quote_is_checked():
    total = ra.summarize(req(), [result([finding(quote="x  =\n1"), finding("security", "y = 2"), finding("other"), finding("data_loss", " ")])],
                         lambda path: {"a.ts": "f() {\n  x = 1\n"}.get(path, ""))
    assert total["blocking"] == 3 and [f["found"] for f in total["findings"]] == [True, False, True, False]


def test_an_earlier_finding_is_closed_only_when_a_part_shows_it():
    r = req(round=2, since=B, findings="one\n\n two \nthree\nfour\n")
    total = ra.summarize(r, [result(previous=[said(1, "corrected"), said(2, "corrected"), said(3, "not_in_this_part")]),
                             result(previous=[said(1, "not_in_this_part"), said(2, "not_corrected")])], lambda p: "")
    assert [p["status"] for p in total["previous"]] == ["corrected", "not_corrected", "not shown to be corrected", "not shown to be corrected"]
    assert total["blocking"] == 3


def comment(r, results, left=None):
    return ra.render(r, ra.summarize(r, results, lambda p: ""), results, left or {}, B, "https://example.invalid/run")


@pytest.mark.parametrize("r, results, blocking, complete, words", [
    (req(), [result()], 0, "yes", "PASSED: no blocking finding. The review of this step ends here"),
    (req(), [result([finding()])], 1, "yes", "round 2 looks at the corrections"),
    (req(round=3, **LATER), [result(previous=[said(1, "not_corrected")])], 1, "yes", "after the last round. The work on this step stops"),
    (req(), [result(), result(part=2, answer=False)], 0, "no", "INCOMPLETE: 1 of 2 parts"),
    (req(), [result(unread=["a.ts"])], 0, "no", "Part 1, not named as read: `` a.ts ``")])
def test_the_comment_says_what_follows(r, results, blocking, complete, words):
    body = comment(r, results, {"generated files": 2})
    m = ra.MARK.match(body)
    assert (m["step"], int(m["round"]), m["commit"], m["complete"], int(m["open"])) == ("pa-02-d", r["round"], A, complete, blocking)
    assert words in body and "Left out, generated files: 2" in body
    assert ("**PASSED" in body) == (complete == "yes" and not blocking)


def test_the_repeat_of_an_incomplete_round_keeps_its_blocking_findings():
    lost = result(part=2, answer=False)
    first = ra.MARK.match(comment(req(), [result([finding()]), lost]))
    assert (first["complete"], first["open"]) == ("no", "1")
    assert ra.check(req(), pull(), [mark(1, 1, "no"), mark(1, 0, "no"), mark(1, 5, "no", step="pa-02-c")], REPO) == 1
    body = comment(req(carried=1), [result()])
    assert ra.MARK.match(body)["open"] == "1" and "**PASSED" not in body and "still count" in body
    # A correction that only the missing part could show is not carried: the repeat shows it.
    again = ra.MARK.match(comment(req(round=2, **LATER), [result(previous=[said(1, "not_in_this_part")]), lost]))
    assert (again["complete"], again["open"]) == ("no", "0")


def test_text_of_the_model_stays_plain_text():
    bad = "<!-- api-review --> <img src=x> @someone [a](https://example.invalid) `x`"
    body = comment(req(), [result([finding(quote="``` @x <b>", title=bad, problem=bad), finding("other", title=bad)])])
    rest = body.split("\n", 1)[1]
    assert "<!--" not in rest and "<img" not in rest and "@someone" not in rest and "](https://example.invalid)" not in rest
    assert "```" not in rest


def test_a_long_comment_keeps_the_blocking_findings():
    body = comment(req(), [result([finding(title="Blocking one")] + [finding("other", problem="long \u00e9" * 300)] * 100)])
    assert len(body.encode()) <= 65_000 and "Blocking one" in body and "more are in the result file" in body and "### Not reviewed" in body
    body = comment(req(), [result([finding(problem="long \u00e9" * 2000)] * 20)])
    assert len(body.encode()) <= 65_000 and "Cut here" in body and ra.MARK.match(body)


# The workflow

def test_the_workflows_are_valid_and_pass_every_input_on():
    folder = ra.ROOT / ".github" / "workflows"
    review, check = (yaml.safe_load((folder / f"{name}.yml").read_text(encoding="utf-8")) for name in ("api-review", "api-review-check"))
    inputs = review[True]["workflow_dispatch"]["inputs"]                     # YAML reads the key "on" as true
    step = next(s for s in review["jobs"]["review"]["steps"] if s.get("id") == "review")
    assert len(inputs) <= 25 and review["jobs"]["review"]["if"] == "github.ref == 'refs/heads/main'"
    assert {name: step["env"][name.upper()] for name in inputs} == {name: f"${{{{ inputs.{name} }}}}" for name in inputs}
    lock = "pip install -q --require-hashes --only-binary :all: -r ops/review/requirements.lock"
    for job in (review["jobs"]["review"], check["jobs"]["tests"]):
        assert lock in [s.get("run") for s in job["steps"]]


def test_the_workflow_starts_by_hand_from_main_and_holds_no_identifier():
    folder = ra.ROOT / ".github" / "workflows"
    text = (folder / "api-review.yml").read_text(encoding="utf-8")
    code = "\n".join(line.split(" #")[0] for line in text.splitlines() if not line.startswith("#"))
    top, jobs = code.split("\njobs:")
    assert "\non:\n  workflow_dispatch:\n" in top and "\npermissions: {}\n" in top
    assert not any(f"  {event}:" in top for event in ("pull_request", "pull_request_target", "push", "schedule", "issue_comment"))
    review, post = jobs.split("\n  comment:\n")
    assert "if: github.ref == 'refs/heads/main'" in review
    assert "id-token: write" in review and review.count(": write") == 1
    assert "pull-requests: write" in post and post.count(": write") == 1 and "secrets." not in post
    for name in ra.IDS:
        assert f"{name}: ${{{{ secrets.{name} }}}}" in review
    for job in (review, post):                                   # an input never becomes part of a command
        for step in job.split("run: ")[1:]:
            assert "${{" not in step.split("\n      - ")[0]
    assert f"options: [{', '.join(ra.MODELS)}]" in top and f"options: [{', '.join(ra.EFFORTS)}]" in top
    check = (folder / "api-review-check.yml").read_text(encoding="utf-8")
    assert "secrets." not in check and "id-token" not in check
    for line in (text + check).splitlines():
        if "uses:" in line:
            assert ra.SHA.fullmatch(line.split("@")[1].split(" ")[0])
    for file in [*folder.glob("api-review*.yml"), *(p for p in ra.HERE.iterdir() if p.suffix in (".py", ".md") and p != Path(__file__))]:
        assert not any(prefix in file.read_text(encoding="utf-8") for prefix in ("wrkspc_", "fdrl_", "svac_", "sk-ant"))
