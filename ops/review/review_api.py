#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# Adapted from tools/review_api.py of TaxFinanceAI (Copyright 2026 the TaxFinanceAI authors, Apache-2.0).
"""One review round of a step of a pull request by the Claude API. Rules and use: docs/development/API-Review.md.

Runs only inside .github/workflows/api-review.yml, always from main; the inputs of that run come as environment
variables. It reads the reviewed commit with git and never runs any of its code.

1. Check the request: an open pull request of this repository, a commit of it, and the limit of rounds of the step.
2. Take the change (round 1: since SINCE or the target branch; later: since the last reviewed commit), leave out SKIP
   or, with PATHS, all that it does not name, add the files of ALSO, and split the whole into parts.
3. MODE=count: ask the API for the number of input tokens, which costs nothing, and stop.
   MODE=review: one request for each part, then one comment for the pull request.

A part without a usable answer, or with a file that the reviewer does not name as read, makes the round INCOMPLETE; it
never counts as passed. No other model takes over: the refusal fallback of the API is left off on purpose.
"""
import json
import os
import re
import secrets
import subprocess
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from fnmatch import fnmatchcase
from pathlib import Path
from threading import Event

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
MODELS = ("claude-sonnet-5-6", "claude-opus-5-6")   # Fable needs the Owner's yes for each use, so it is not offered
EFFORTS = ("low", "medium", "high", "xhigh")
ROUNDS = 3
CONTEXT = 25                # unchanged lines around a change
PART_CHARS = 240_000        # about 75,000 tokens: small enough to be read closely
OVERLAP_LINES = 40          # repeated when one file has to be cut
BRIEF_CHARS = 240_000
COMMENT_BYTES = 60_000      # GitHub takes 65,536 characters
WORKERS = 3
BOT = "github-actions[bot]"
SHA = re.compile(r"[0-9a-f]{40}")
STEP = re.compile(r"[a-z0-9][a-z0-9-]{0,40}")
MARK = re.compile(r"<!-- api-review step=(?P<step>[a-z0-9-]+) round=(?P<round>[123]) commit=(?P<commit>[0-9a-f]{40}) "
                  r"complete=(?P<complete>yes|no) blocking=(?P<open>\d+) -->")
SKIP = {
    "documents (name them in paths to review them)": ("docs/*", "README.md", "AGENTS.md", "CLAUDE.md", "LICENSE"),
    "generated files": ("packages/contracts/generated/*", "package-lock.json", "*/requirements.lock"),
}
KINDS = {"data_loss": "data loss", "wrong_result": "wrong result", "security": "security hole"}
TEXT = {"type": "string"}


def obj(**fields):
    return {"type": "object", "properties": fields, "required": list(fields), "additionalProperties": False}


SCHEMA = obj(
    files_read={"type": "array", "items": TEXT},
    findings={"type": "array", "items": obj(
        kind={"type": "string", "enum": [*KINDS, "other"]}, file=TEXT, line={"type": "integer"}, quote=TEXT,
        title=TEXT, problem=TEXT, example=TEXT, correction=TEXT)},
    previous={"type": "array", "items": obj(
        number={"type": "integer"}, status={"type": "string", "enum": ["corrected", "not_corrected", "not_in_this_part"]},
        reason=TEXT)})


class Refused(Exception):
    """The request does not meet the rules; nothing was sent to the API."""


def git(*args, root=ROOT):
    return subprocess.run(["git", "-c", "core.quotePath=false", *args], cwd=root, capture_output=True, check=True
                          ).stdout.decode("utf-8", "replace")


def part_of(old, new, root=ROOT):
    return not subprocess.run(["git", "merge-base", "--is-ancestor", old, new], cwd=root, capture_output=True).returncode


def gh(path):
    pages = subprocess.run(["gh", "api", "--paginate", "--slurp", path], capture_output=True, check=True).stdout
    return json.loads(pages)


# 1. The request

def check(req, pull, comments, repo):
    """Refuse a request that breaks a rule of the review. Gives the number of blocking findings that an incomplete run of
    the same round has already put into the pull request: a repeat never makes them disappear."""
    for name in ("commit", "since"):
        if (req[name] or name == "commit") and not SHA.fullmatch(req[name]):
            raise Refused(f"{name} is not a full commit SHA")
    if not STEP.fullmatch(req["step"]):
        raise Refused("the name of a step has small letters, digits and hyphens only, for example pa-02-d")
    if req["model"] not in MODELS or req["effort"] not in EFFORTS:
        raise Refused("this model or effort is not allowed")
    if pull["state"] != "open":
        raise Refused("the pull request is not open")
    if (pull["head"]["repo"] or {}).get("full_name", "").lower() != repo.lower():
        raise Refused("the pull request comes from another repository")
    if req["round"] not in range(1, ROUNDS + 1):
        raise Refused(f"there are at most {ROUNDS} rounds")
    if req["round"] == 1 and req["findings"]:
        raise Refused("round 1 takes no earlier findings")
    if req["round"] > 1 and not (req["since"] and earlier(req["findings"])):
        raise Refused("round 2 and 3 need the last reviewed commit and the findings that were corrected")
    marks = [m for c in comments if c["user"]["login"] == BOT and (m := MARK.match(c["body"])) and m["step"] == req["step"]]
    done = {int(m["round"]): m for m in marks if m["complete"] == "yes"}
    if any(n >= req["round"] for n in done):
        raise Refused(f"round {req['round']} or a later one of this step is already complete")
    if done and done[max(done)]["open"] == "0":
        raise Refused("the last round of this step found nothing blocking: its review has ended")
    if halves := {int(m["round"]) for m in marks if int(m["round"]) < req["round"]} - set(done):
        raise Refused(f"round {min(halves)} of this step is incomplete: repeat it first")
    before = done.get(req["round"] - 1)
    if before and before["commit"] != req["since"]:
        raise Refused(f"the round before reviewed {before['commit']}: name this commit as the last reviewed one")
    if before and (named := len(earlier(req["findings"]))) < int(before["open"]):
        raise Refused(f"the round before left {before['open']} blocking findings open, and {named} {'is' if named == 1 else 'are'} "
                      "named: name them all, one on each line, a rejected one with its reason")
    return max((int(m["open"]) for m in marks if int(m["round"]) == req["round"]), default=0)


# 2. The change

def skipped(path):
    return next((reason for reason, globs in SKIP.items() if any(fnmatchcase(path, g) for g in globs)), None)


def takes(entries, path):
    """An entry is a path or a pattern; a star also stands for folders."""
    return any(path == e or fnmatchcase(path, e) for e in entries)


def numbered(patch):
    """The patch of one file with the line numbers of the new version."""
    out, n = [], None
    for line in patch.split("\n")[:-1]:
        if m := re.match(r"@@ -\S+ \+(\d+)", line):
            n = int(m[1])
            out.append(line)
        elif n is None:
            if line.startswith(("new file", "deleted file", "Binary files")):
                out.append(line)
        elif line.startswith("-"):
            out.append(f"{'':6} {line}")
        elif not line.startswith("\\"):
            out.append(f"{n:6} {line}")
            n += 1
    return out


def changes(base, head, paths=(), also=(), root=ROOT):
    """[(path, numbered lines)] of the files to review, and {reason: number of files} of the others. A file of ``also``
    comes whole: with its change marked in it or, when it did not change, as it is."""
    changed = git("diff", "--name-only", "--no-renames", "-z", base, head, root=root).split("\0")[:-1]
    # Only files: a submodule (160000) or a symbolic link (120000) has no text of its own to read.
    tree = [row.split("\t", 1)[1] for row in git("ls-tree", "-r", "-z", head, root=root).split("\0")[:-1]
            if row.startswith("100")]
    for entry in paths:
        if not any(takes([entry], p) for p in changed):
            raise Refused(f"no changed file for the entry {entry}")
    for entry in also:
        if not any(takes([entry], p) for p in [*tree, *changed]):
            raise Refused(f"no file for the entry {entry}")
    files, left = [], {}
    for path in changed:
        whole = takes(also, path)
        reason = None if whole or takes(paths, path) else "changed files outside the named paths" if paths else skipped(path)
        if not reason:
            lines = numbered(git("diff", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color",
                                 f"--unified={1_000_000 if whole else CONTEXT}", base, head, "--", f":(literal){path}",
                                 root=root))
            if not any(line.startswith("Binary files") for line in lines):
                files.append((path, lines))
                continue
            reason = "binary files"
        left[reason] = left.get(reason, 0) + 1
    if not files:
        raise Refused("nothing to review: every changed file is left out by rule" if changed else "nothing has changed")
    for path in tree:
        if path in changed or not takes(also, path):
            continue
        text = git("show", f"{head}:{path}", root=root)
        if "\0" in text:
            left["binary files"] = left.get("binary files", 0) + 1
        else:
            rows = text.removesuffix("\n").split("\n")
            files.append((path, ["not changed, for reference"] + [f"{n:6}  {row}" for n, row in enumerate(rows, 1)]))
    return files, left


def split(files, limit=PART_CHARS):
    """Parts of whole files in the order given; only a file above the limit is cut, with an overlap."""
    pieces = []
    for path, lines in files:
        start, count = 0, len(pieces)
        while True:
            end, size = start, 0
            while end < len(lines) and (size + len(lines[end]) < limit or end == start):
                size += len(lines[end]) + 1
                end += 1
            pieces.append([path, lines[start:end], size])
            if end >= len(lines):
                break
            start = max(end - OVERLAP_LINES, start + 1)
        if len(pieces) - count > 1:
            for i, piece in enumerate(pieces[count:], 1):
                piece[0] = f"{path} (piece {i} of {len(pieces) - count})"
    parts, size = [], limit
    for title, lines, length in pieces:
        if size + length > limit:
            parts.append({"files": [], "text": ""})
            size = 0
        parts[-1]["files"].append(title)
        parts[-1]["text"] += f"=== {title}\n" + "\n".join(lines) + "\n\n"
        size += length
    return parts


# 3. The API

IDS = ("ANTHROPIC_FEDERATION_RULE_ID", "ANTHROPIC_ORGANIZATION_ID", "ANTHROPIC_SERVICE_ACCOUNT_ID",
       "ANTHROPIC_WORKSPACE_ID")
USAGE = ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens")


def github_identity():
    """A fresh identity token of this run; the API takes each one only once."""
    url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"] + "&audience=https://api.anthropic.com"
    ask = urllib.request.Request(url, headers={"Authorization": "Bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]})
    with urllib.request.urlopen(ask, timeout=30) as answer:
        return json.load(answer)["value"]


def api_client():
    import anthropic
    from anthropic.lib.credentials import WorkloadIdentityCredentials
    return anthropic.Anthropic(max_retries=5, credentials=WorkloadIdentityCredentials(
        identity_token_provider=github_identity,
        **{name.removeprefix("ANTHROPIC_").lower(): os.environ[name] for name in IDS}))


def earlier(findings):
    """The findings to check again, one for each line that is not empty."""
    return [line.strip() for line in findings.splitlines() if line.strip()]


def request(req, parts, i, brief):
    names = "\n".join(f"part {n}: {', '.join(p['files'])}" for n, p in enumerate(parts, 1))
    shared = f"Step {req['step']}, round {req['round']} of at most {ROUNDS}.\n\n<files>\n{names}\n</files>\n"
    if brief:
        shared += f"\n<brief>\n{brief}\n</brief>\n"
    if req["findings"]:
        rows = "\n".join(f"{n}. {text}" for n, text in enumerate(earlier(req["findings"]), 1))
        shared += f"\n<earlier_findings>\n{rows}\n</earlier_findings>\n"
    return {
        "model": req["model"],
        "system": (HERE / "review_prompt.md").read_text(encoding="utf-8"),
        "thinking": {"type": "adaptive"},
        "output_config": {"effort": req["effort"], "format": {"type": "json_schema", "schema": SCHEMA}},
        "messages": [{"role": "user", "content": [
            {"type": "text", "text": shared, "cache_control": {"type": "ephemeral"}},
            {"type": "text", "text": f"<part number=\"{i + 1}\" of=\"{len(parts)}\">\n{parts[i]['text']}</part>\n\n"
                                     "Review this part."}]}],
    }


def for_all(error):
    """An error that every further request would meet as well: no credit, no access, a request the API rejects."""
    return getattr(error, "status_code", None) in (400, 401, 402, 403, 404)


def ask(client, body):
    """(answer or None, reason, messages). One more try when the answer did not meet the schema or broke off; the SDK
    itself repeats only requests that failed before their first byte."""
    import anthropic
    messages = []
    for last in (False, True):
        try:
            with client.messages.stream(max_tokens=128_000, **body) as stream:
                message = stream.get_final_message()
        except anthropic.APIError as e:
            if last or for_all(e):
                raise
            continue
        messages.append(message)
        if message.stop_reason != "schema_enforcement_failed":
            break
    if not message.model.startswith(body["model"]):
        return None, f"answered by another model ({message.model})", messages
    if message.stop_reason != "end_turn":
        return None, f"stopped: {message.stop_reason}", messages
    return json.loads(next(b.text for b in reversed(message.content) if b.type == "text")), "", messages


def bare(title):
    """The path in the title of a file or of a piece of it."""
    return re.sub(r" \(piece \d+ of \d+\)$", "", title.strip().removeprefix("=== "))


def unread(part, answer):
    """The files of a part that the answer does not name as read."""
    return sorted({bare(name) for name in part["files"]} - {bare(name) for name in answer["files_read"]})


def review(client, req, parts, brief):
    """One result for each part. An error that concerns all parts stops those that have not begun."""
    import anthropic
    stop = Event()

    def one(i):
        result = {"part": i + 1, "files": parts[i]["files"], "answer": None, "reason": "", "unread": [], "usage": [],
                  "models": []}
        if stop.is_set():
            return {**result, "reason": "not sent after the error of another part"}
        try:
            for _ in range(2):                          # once more when files of the part are not named as read
                answer, result["reason"], messages = ask(client, request(req, parts, i, brief))
                result["usage"] += [{k: getattr(m.usage, k) or 0 for k in USAGE} for m in messages]
                result["models"] = sorted({*result["models"], *(m.model for m in messages)})
                if not answer:
                    break
                result["unread"] = unread(parts[i], answer)
                if result["answer"]:                    # a repeat adds to the first answer and never replaces it
                    for name in ("findings", "previous"):
                        answer[name] = result["answer"][name] + [x for x in answer[name] if x not in result["answer"][name]]
                result["answer"] = answer
                if not result["unread"]:
                    break
        except anthropic.APIStatusError as e:
            result["reason"] = f"API error {e.status_code} {e.type}"
            if for_all(e):
                stop.set()
            print(f"part {i + 1}: {e}", file=sys.stderr)
        except Exception as e:                          # one part never takes the answers of the others with it
            result["reason"] = type(e).__name__
            if isinstance(e, anthropic.AnthropicError) and not isinstance(e, anthropic.APIError):
                stop.set()                              # such as a refused sign-in
            print(f"part {i + 1}: {e!r}", file=sys.stderr)
        print(f"part {i + 1} of {len(parts)}: {result['reason'] or 'reviewed'}", flush=True)
        return result

    first = one(0)                                      # alone, so that the others read the shared text from the cache
    with ThreadPoolExecutor(WORKERS) as pool:
        return [first, *pool.map(one, range(1, len(parts)))]


# 4. The result

def squeeze(text):
    return re.sub(r"\s+", " ", text).strip()


def whole_answer(result):
    return bool(result["answer"]) and not result["unread"] and not result["reason"]


def summarize(req, results, text_of):
    """Count what is open. ``text_of(path)`` gives a reviewed file with its removed lines, to find the quotes in."""
    findings = [f for r in results if r["answer"] for f in r["answer"]["findings"]]
    for f in findings:
        f["found"] = bool(squeeze(f["quote"])) and squeeze(f["quote"]) in squeeze(text_of(bare(f["file"])))
    previous = []
    for n, text in enumerate(earlier(req["findings"]), 1):
        said = [p for r in results if r["answer"] for p in r["answer"]["previous"] if p["number"] == n]
        hit = next((p for s in ("not_corrected", "corrected") for p in said if p["status"] == s), None)
        previous.append({"number": n, "text": text, "status": hit["status"] if hit else "not shown to be corrected",
                         "reason": hit["reason"] if hit else ""})
    blocking = [f for f in findings if f["kind"] in KINDS]
    complete = all(map(whole_answer, results))
    # In an incomplete round a missing part may still show a correction; the repeat decides about it.
    still = [p for p in previous if p["status"] == "not_corrected" or complete and p["status"] != "corrected"]
    return {"complete": complete, "findings": findings, "previous": previous, "carried": req["carried"],
            "blocking": len(blocking) + len(still) + req["carried"]}


def plain(text):
    """Text of the model as plain text in a comment: no markup, no mention of a person, no link."""
    text = re.sub(r"([\\`*_\[\]#|~])", r"\\\1", squeeze(text)).replace("&", "&amp;").replace("<", "&lt;")
    return text.replace("@", "@\u200b").replace("://", ":\u200b//")


def code(text):
    return "`` " + squeeze(text)[:300].replace("`", "'") + " ``"


def verdict(req, total, results):
    if not total["complete"]:
        missing = sum(not whole_answer(r) for r in results)
        return (f"INCOMPLETE: {missing} of {len(results)} parts have no full answer. This round does not count as "
                "passed. Repeat it, or use a Claude thread when the credit of the API is used up.")
    if not total["blocking"]:
        return "PASSED: no blocking finding. The review of this step ends here; there is no further round."
    if req["round"] < ROUNDS:
        return (f"NOT PASSED: {total['blocking']} blocking. Correct only these; round {req['round'] + 1} looks at the "
                "corrections and what they affect.")
    return (f"NOT PASSED: {total['blocking']} blocking after the last round. The work on this step stops and an Owner gate "
            "opens; there is no further round.")


def render(req, total, results, left, base, run_url):
    """The comment: the mark that later rounds read comes first."""
    used = {k: sum(u[k] for r in results for u in r["usage"]) for k in USAGE}
    models = ", ".join(sorted({m for r in results for m in r["models"]})) or "none"
    head = [f"<!-- api-review step={req['step']} round={req['round']} commit={req['commit']} "
            f"complete={'yes' if total['complete'] else 'no'} blocking={total['blocking']} -->",
            f"## Independent review of {req['step']} by the Claude API, round {req['round']} of at most {ROUNDS}", "",
            f"**{verdict(req, total, results)}**", "",
            f"- Range {base}..{req['commit']}",
            f"- Model reported by the API: {models}, effort {req['effort']}; {len(results)} parts",
            f"- Tokens: {used['input_tokens'] + used['cache_creation_input_tokens'] + used['cache_read_input_tokens']:,} in "
            f"({used['cache_read_input_tokens']:,} from the cache), {used['output_tokens']:,} out",
            f"- [Run on GitHub]({run_url}), started by {plain(req['actor'])}. Code read only; this review ran no test.", ""]
    if total["carried"]:
        head += [f"{total['carried']} of the blocking findings are in the comment of the incomplete run of this round and "
                 "still count. Name them as earlier findings in the next round.", ""]
    if total["previous"]:
        head += ["### Earlier findings", ""]
        head += [f"{p['number']}. {p['status'].replace('_', ' ')}: {plain(p['text'])[:400]}"
                 + (f" ({plain(p['reason'])})" if p["reason"] else "") for p in total["previous"]] + [""]
    blocking = [f for f in total["findings"] if f["kind"] in KINDS]
    other = [f for f in total["findings"] if f["kind"] not in KINDS]
    if blocking:
        head += ["### New blocking findings" if total["previous"] else "### Blocking findings", ""]
    for n, f in enumerate(blocking, 1):
        head += [f"**{n}. {plain(f['title'])}** ({KINDS[f['kind']]})", "", f"{code(f['file'])} line {f['line']}: {code(f['quote'])}"
                 + ("" if f["found"] else " (this quote is not in the reviewed file: check it first)"), "",
                 f"{plain(f['problem'])}", "", f"Example: {plain(f['example'])}", "", f"Correction: {plain(f['correction'])}", ""]
    tail = ["### Not reviewed", ""]
    tail += [f"- Part {r['part']}, {r['reason']}: {', '.join(code(f) for f in r['files'])}" for r in results if not r["answer"]]
    tail += [f"- Part {r['part']}, not named as read: {', '.join(map(code, r['unread']))}"
             + (f" (repeat: {r['reason']})" if r["reason"] else "") for r in results if r["unread"]]
    tail += [f"- Left out, {reason}: {n}" for reason, n in sorted(left.items())]
    if len(tail) == 2:
        tail.append("- Nothing")
    read = sorted({bare(f) for r in results if r["answer"] for f in r["files"]} - {f for r in results for f in r["unread"]})
    tail += ["", f"Files that the reviewer names as read (its own statement): {len(read)}. "
             + ", ".join(map(code, read[:60])) + (f" and {len(read) - 60} more in the result file" if len(read) > 60 else ""),
             "", "This is a review by an AI, not a test and not an approval of the Owner. It allows no merge, deployment or cost.",
             "", "---", "_Generated by [Claude Code](https://claude.ai/code)_"]
    for shown in (len(other), 40, 20, 10, 0):
        rows = [f"- {plain(f['title'])}. {code(f['file'])} line {f['line']}. {plain(f['problem'])}" for f in other[:shown]]
        if shown < len(other):
            rows.append(f"- {len(other) - shown} more are in the result file of the run.")
        body = "\n".join(head + (["### Other findings, for the next version", "", *rows, ""] if other else []) + tail)
        if len(body.encode()) <= COMMENT_BYTES:
            return body
    return body.encode()[:COMMENT_BYTES].decode("utf-8", "ignore") + "\n\nCut here; the whole result is in the result file of the run."


def write_output(name, value):
    end = secrets.token_hex(16)
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
        out.write(f"{name}<<{end}\n{value}\n{end}\n")


def main():
    env, repo = os.environ, os.environ["GITHUB_REPOSITORY"]
    if not re.fullmatch(r"[1-9]\d*", env["PR"]):
        raise Refused("the pull request is not a number")
    req = {"pr": int(env["PR"]), "round": int(env["ROUND"]), "actor": env["GITHUB_ACTOR"],
           "paths": env["PATHS"].split(), "also": env["ALSO"].split(),
           **{k: env[k.upper()].strip() for k in ("step", "commit", "since", "findings", "brief", "mode", "model", "effort")}}
    pull = gh(f"repos/{repo}/pulls/{req['pr']}")[0]
    comments = [c for page in gh(f"repos/{repo}/issues/{req['pr']}/comments?per_page=100") for c in page]
    req["carried"] = check(req, pull, comments, repo)
    if empty := [name for name in IDS if not env.get(name)]:
        raise Refused("repository secrets not set: " + ", ".join(empty))
    git("fetch", "--quiet", "origin", req["commit"], pull["base"]["sha"], pull["head"]["sha"])
    if not part_of(req["commit"], pull["head"]["sha"]):
        raise Refused("the commit is not part of the pull request")
    base = req["since"] or git("merge-base", pull["base"]["sha"], req["commit"]).strip()
    if not part_of(base, req["commit"]):
        raise Refused("the earlier commit is not part of the reviewed commit")
    files, left = changes(base, req["commit"], req["paths"], req["also"])
    parts = split(files)
    brief = git("show", f"{req['commit']}:{req['brief']}") if req["brief"] else ""
    if len(brief) > BRIEF_CHARS:
        raise Refused("the brief is too long")
    print(f"{len(files)} files in {len(parts)} parts; left out: {left}", flush=True)
    client = api_client()
    if req["mode"] != "review":
        tokens = [client.messages.count_tokens(**request(req, parts, i, brief)).input_tokens for i in range(len(parts))]
        line = f"{len(files)} files, {len(parts)} parts, {sum(tokens):,} input tokens (largest part {max(tokens):,}). Nothing was reviewed."
        print(line)
        with open(env["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as out:
            out.write(line + "\n")
        return
    results = review(client, req, parts, brief)
    texts = dict(files)
    total = summarize(req, results, lambda path: "\n".join(line[8:] for line in texts.get(path, [])))
    run_url = f"{env['GITHUB_SERVER_URL']}/{repo}/actions/runs/{env['GITHUB_RUN_ID']}"
    Path("review-result.json").write_text(json.dumps({"request": req, "base": base, "left_out": left, "total": total,
                                                      "parts": results}, indent=1), encoding="utf-8")
    write_output("comment", render(req, total, results, left, base, run_url))
    write_output("complete", "yes" if total["complete"] else "no")


if __name__ == "__main__":
    try:
        main()
    except Refused as e:
        sys.exit(f"::error::{e}")
