import importlib.machinery
import importlib.util
import io
import json
import os
import re
import subprocess
import tempfile
import time
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
loader = importlib.machinery.SourceFileLoader("job", str(HERE / "job"))
spec = importlib.util.spec_from_loader("job", loader)
job = importlib.util.module_from_spec(spec)
loader.exec_module(job)

FEATURES = ["auth", "equipment", "batch", "brew-day", "catalogue", "recipes", "misc", "fermentation",
            "live-numbers", "shopping-list", "water", "substitution", "conflict-notice", "re-auth",
            "delete", "security-headers"]


def paragraphs(text):
    """Blank-line blocks, with each `- ` or `N. ` list item counted on its own."""
    out = []
    for block in re.split(r"\n\s*\n", text):
        current = []
        for line in block.splitlines():
            if re.match(r"(- |\d+\. )", line) and current:
                out.append("\n".join(current))
                current = []
            current.append(line)
        if current:
            out.append("\n".join(current))
    return out


def links(text):
    text = re.sub(r"`[^`]*`", "", text)
    return re.findall(r"\[[^\]]*\]\(([^)\s]+)\)", text), re.findall(r"\[\[([^\]]+)\]\]", text)


class ClaudeMdTest(unittest.TestCase):
    def test_claude_md_is_short_with_short_paragraphs(self):
        text = (ROOT / "CLAUDE.md").read_text()
        self.assertLess(len(text.splitlines()), 120)
        long = [p[:60] for p in paragraphs(text) if len(p) > 600]
        self.assertEqual(long, [])

    def test_links_resolve(self):
        files = [ROOT / "CLAUDE.md"] + sorted((ROOT / "docs" / "features").glob("*.md"))
        wiki = {p.stem for p in (ROOT / "wiki").rglob("*.md")}
        broken = []
        for f in files:
            targets, names = links(f.read_text())
            for t in targets:
                if re.match(r"(https?|mailto):", t) or t.startswith("#"):
                    continue
                if not (f.parent / t.split("#")[0]).exists():
                    broken.append(f"{f.name}: {t}")
            broken += [f"{f.name}: [[{n}]]" for n in names if n not in wiki]
        self.assertEqual(broken, [])

    def test_feature_files_exist_and_are_indexed(self):
        for area in FEATURES:
            self.assertTrue((ROOT / "docs" / "features" / f"{area}.md").exists(), area)
        targets, _ = links((ROOT / "CLAUDE.md").read_text())
        for f in (ROOT / "docs" / "features").glob("*.md"):
            self.assertIn(f"docs/features/{f.name}", targets)


def write_transcript(root, session, agent_id, prompt, input_tokens, agent_type):
    d = root / session / "subagents"
    d.mkdir(parents=True, exist_ok=True)
    lines = [{"message": {"content": prompt}},
             {"type": "assistant", "message": {"id": f"m-{agent_id}", "model": "claude-sonnet-5-5",
                                               "usage": {"input_tokens": input_tokens}}}]
    (d / f"agent-{agent_id}.jsonl").write_text("\n".join(json.dumps(l) for l in lines) + "\n")
    if agent_type:
        (d / f"agent-{agent_id}.meta.json").write_text(json.dumps({"agentType": agent_type}))


class CostByAgentTest(unittest.TestCase):
    def test_groups_by_agent_type_and_sums_to_cost_usd(self):
        with tempfile.TemporaryDirectory() as config, tempfile.TemporaryDirectory() as jobs:
            projects = Path(config) / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(job.REPO))
            prompt = f"Job: 001-x. Job folder: {Path(jobs) / '001-x'}/. Main checkout: x."
            write_transcript(projects, "s1", "a", prompt, 1_000_000, "spec-writer")
            write_transcript(projects, "s1", "b", prompt, 2_000_000, "builder")
            write_transcript(projects, "s2", "c", prompt, 500_000, None)
            write_transcript(projects, "s2", "d", "Job folder: /elsewhere/002-y/.", 9_000_000, "builder")
            with mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": config}), \
                    mock.patch.object(job, "JOBS", Path(jobs)):
                breakdown = job.cost_by_agent({"id": "001-x"})
                total = job.cost_usd({"id": "001-x"})
        self.assertEqual({k: round(v, 2) for k, v in breakdown.items()},
                         {"spec-writer": 2.0, "builder": 4.0, "unknown": 1.0})
        self.assertEqual(total, 7.0)
        self.assertEqual(round(sum(breakdown.values()), 2), total)


class Jobs:
    """A temp jobs folder with GitHub side effects mocked."""

    def __init__(self, test):
        self.dir = Path(tempfile.mkdtemp())
        test.addCleanup(lambda: subprocess.run(["rm", "-rf", str(self.dir)]))
        self.labels, self.comments = [], []
        head = subprocess.CompletedProcess([], 0, "abc123\n", "")
        for p in (mock.patch.object(job, "JOBS", self.dir),
                  mock.patch.object(job, "label", side_effect=lambda *a, **k: self.labels.append((a, k))),
                  mock.patch.object(job, "comment", side_effect=lambda *a: self.comments.append(a)),
                  mock.patch.object(job, "gh_json", return_value={"isDraft": False}),
                  mock.patch.object(job, "git", return_value=head),
                  mock.patch.object(job, "cost_by_agent", return_value={"builder": 5.0, "spec-writer": 2.1})):
            p.start()
            test.addCleanup(p.stop)

    def make(self, **fields):
        j = {"id": "001-x", "issue": 9, "pr": None, "stage": "spec", "round": 0, "round_limit": 2,
             "agents": {"reviewers": {}}, "reviews": {}, "gate": None, "cost_usd": 7.1,
             "cost_cap_usd": 6.0, "worktree": str(self.dir / "wt")}
        j.update(fields)
        (self.dir / j["id"]).mkdir(exist_ok=True)
        (self.dir / j["id"] / "spec.md").write_text("# Spec\n")
        return j


class ParkTest(unittest.TestCase):
    def test_spec_job_over_cap_parks_instead_of_building(self):
        jobs = Jobs(self)
        j = job.advance(jobs.make(), "build")
        self.assertEqual(j["stage"], "needs-human")
        self.assertEqual(j["round"], 0)
        self.assertEqual(j["round_limit"], 2)
        self.assertNotIn("cost_at_round_start", j)
        decision = (jobs.dir / "001-x" / "decision.md").read_text()
        self.assertTrue(decision.startswith("ESCALATE"))
        for text in ("$7.10", "$6.00", "round 0: $7.10", "builder: $5.00", "spec-writer: $2.10"):
            self.assertIn(text, decision)
        self.assertIn((("issue", 9), {"add": job.LABELS["needs_human"]}), jobs.labels)
        self.assertEqual(jobs.comments[0][:2], ("issue", 9))

    def test_spec_job_cannot_be_sent_to_needs_human_directly(self):
        jobs = Jobs(self)
        with self.assertRaises(job.Refused):
            job.advance(jobs.make(cost_usd=1.0), "needs-human")

    def test_failed_gate_over_cap_parks_with_round_unchanged(self):
        jobs = Jobs(self)
        j = jobs.make(stage="gate", round=1, pr=5, cost_at_round_start={"1": 2.0})
        (jobs.dir / "001-x" / "round-1").mkdir()
        (jobs.dir / "001-x" / "round-1" / "checks.md").write_text("GATE: FAIL\nCOMMIT: abc123\n")
        j = job.advance(j, "build")
        self.assertEqual(j["stage"], "needs-human")
        self.assertEqual(j["round"], 1)
        self.assertFalse((jobs.dir / "001-x" / "round-2").exists())
        decision = (jobs.dir / "001-x" / "decision.md").read_text()
        self.assertIn("round 0: $2.00", decision)
        self.assertIn("round 1: $5.10", decision)
        self.assertEqual(jobs.comments[0][:2], ("pr", 5))

    def test_job_under_cap_starts_round_one(self):
        jobs = Jobs(self)
        j = job.advance(jobs.make(cost_usd=6.0), "build")
        self.assertEqual(j["stage"], "build")
        self.assertEqual(j["round"], 1)
        self.assertEqual(j["cost_at_round_start"], {"1": 6.0})
        self.assertFalse((jobs.dir / "001-x" / "decision.md").exists())

    def test_feedback_is_never_refused_for_cost_and_raises_the_cap(self):
        jobs = Jobs(self)
        j = jobs.make(stage="needs-human", round=0)
        (jobs.dir / "001-x" / "decision.md").write_text("ESCALATE\n\n## Why\nover\n")
        old = time.time() - 60
        os.utime(jobs.dir / "001-x" / "decision.md", (old, old))
        (jobs.dir / "001-x" / "feedback-1.md").write_text("# Feedback 1\n\ngo on\n")
        with mock.patch.dict(job.CONFIG, {"max_cost_usd_per_job": 4.0}):
            j = job.advance(j, "build")
        self.assertEqual(j["stage"], "build")
        self.assertEqual(j["round"], 1)
        self.assertEqual(j["cost_cap_usd"], 11.1)
        self.assertEqual(j["cost_at_round_start"], {"1": 7.1})


class CreateTest(unittest.TestCase):
    def create(self):
        jobs = Jobs(self)
        issue = {"number": 9, "title": "Some thing", "url": "u", "state": "OPEN",
                 "labels": [{"name": job.LABELS["queue"]}]}
        with mock.patch.object(job, "fetch_issue", return_value=issue), \
                mock.patch.object(job, "write_issue_md"), redirect_stdout(io.StringIO()):
            job.cmd_create("9")
        return json.loads((jobs.dir / "001-some-thing" / "job.json").read_text())

    def test_writes_the_default_cap(self):
        self.assertEqual(job.MAX_COST_USD_PER_JOB, 6.0)
        self.assertEqual(self.create()["cost_cap_usd"], 6.0)

    def test_config_overrides_the_default_cap(self):
        with mock.patch.dict(job.CONFIG, {"max_cost_usd_per_job": 2.5}):
            self.assertEqual(self.create()["cost_cap_usd"], 2.5)


class SummaryTest(unittest.TestCase):
    def test_marks_jobs_over_their_cap(self):
        jobs = Jobs(self)
        for jid, cap in (("001-over", 6.0), ("002-under", None), ("003-raised", 12.0)):
            j = jobs.make(id=jid, started="2026-12-07T10:00:00Z", ended="2026-12-07T10:30:00Z", cost_cap_usd=cap)
            if cap is None:
                del j["cost_cap_usd"]
            (jobs.dir / jid / "job.json").write_text(json.dumps(j))
        costs = {"001-over": 7.1, "002-under": 6.0, "003-raised": 7.1}
        out = io.StringIO()
        with mock.patch.object(job, "cost_usd", side_effect=lambda j: costs[j["id"]]), redirect_stdout(out):
            job.cmd_summary([])
        lines = out.getvalue().splitlines()
        row = {l.split()[0]: l for l in lines[1:4]}
        self.assertIn("$7.10 (over $6.00 cap)", row["001-over"])
        self.assertNotIn("over", row["002-under"])
        self.assertNotIn("over", row["003-raised"])
        self.assertTrue(lines[4].startswith("total $20.20"))
        self.assertEqual(lines[5], "over cost cap: 001-over")


if __name__ == "__main__":
    unittest.main()
