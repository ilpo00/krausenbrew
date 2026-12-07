import importlib.machinery
import importlib.util
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
loader = importlib.machinery.SourceFileLoader("job", str(HERE / "job"))
spec = importlib.util.spec_from_loader("job", loader)
job = importlib.util.module_from_spec(spec)
loader.exec_module(job)


class ReviewLaterTest(unittest.TestCase):
    def test_refuses_a_branch_that_only_changes_review_later(self):
        self.assertTrue(job.only_review_later(["docs/review-later.md"]))

    def test_allows_review_later_with_other_changes(self):
        self.assertFalse(job.only_review_later(["docs/review-later.md", "lib/a.ts"]))
        self.assertFalse(job.only_review_later(["lib/a.ts"]))


BLOCK = "<!-- factory:proof -->\n**Gate**\n- new\n<!-- /factory:proof -->"


class ProofBodyTest(unittest.TestCase):
    def test_replaces_an_existing_block(self):
        before = "Closes #1\n\n## Proof\n\n**What changed**\n- x\n\n"
        after = "\n\n**How to verify**\n1. y\n"
        old = "<!-- factory:proof -->\n**Gate**\n- old\n<!-- /factory:proof -->"
        self.assertEqual(job.pr_body_with_proof(before + old + after, BLOCK), before + BLOCK + after)

    def test_inserts_after_the_proof_heading(self):
        body = "Closes #1\n\n## Proof\n\n**How to verify**\n1. y\n"
        self.assertEqual(job.pr_body_with_proof(body, BLOCK),
                         "Closes #1\n\n## Proof\n" + BLOCK + "\n\n**How to verify**\n1. y\n")

    def test_appends_a_proof_heading(self):
        self.assertEqual(job.pr_body_with_proof("Closes #1\n", BLOCK), "Closes #1\n\n## Proof\n" + BLOCK + "\n")

    def test_twice_gives_one_block(self):
        for body in ("Closes #1\n\n## Proof\n\n**How to verify**\n", "Closes #1"):
            once = job.pr_body_with_proof(body, BLOCK)
            self.assertEqual(job.pr_body_with_proof(once, BLOCK), once)
            self.assertEqual(once.count("<!-- factory:proof -->"), 1)


class AdvanceReviewTest(unittest.TestCase):
    HEAD = "3f9c2a1b7e4d5c6a8b9f0e1d2c3b4a5968778695"

    def advance(self, proof_result):
        calls = []

        def fake_run(cmd, cwd=job.REPO, check=True):
            calls.append(("run", cmd))
            if isinstance(proof_result, Exception):
                raise proof_result
            return subprocess.CompletedProcess(cmd, 0, proof_result, "")

        def fake_gh(*args):
            if args[:2] == ("pr", "edit"):
                calls.append(("gh", list(args), Path(args[-1]).read_text()))
                return ""
            calls.append(("gh", list(args)))
            return "Closes #1\n\n## Proof\n\n**How to verify**\n1. y\n"

        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "001-x" / "round-1").mkdir(parents=True)
            (Path(d) / "001-x" / "round-1" / "checks.md").write_text(f"GATE: PASS\nCOMMIT: {self.HEAD}\n\n## Summary\n")
            j = {"id": "001-x", "stage": "gate", "round": 1, "round_limit": 2, "pr": 7, "worktree": d,
                 "agents": {"reviewers": {}}, "reviews": {}}
            head = subprocess.CompletedProcess([], 0, self.HEAD + "\n", "")
            with mock.patch.object(job, "JOBS", Path(d)), \
                    mock.patch.object(job, "git", return_value=head), \
                    mock.patch.object(job, "run", side_effect=fake_run), \
                    mock.patch.object(job, "gh", side_effect=fake_gh), \
                    mock.patch.object(job, "gh_json") as gh_json:
                try:
                    return job.advance(j, "review"), calls
                finally:
                    gh_json.assert_not_called()

    def test_writes_the_proof_into_the_pr_body(self):
        result, calls = self.advance(BLOCK + "\n")
        self.assertEqual(result["stage"], "review")
        self.assertEqual(calls[0], ("run", [str(job.BIN / "proof"), "001-x"]))
        edit = calls[-1]
        self.assertEqual(edit[1][:4], ["pr", "edit", "7", "--body-file"])
        self.assertEqual(edit[2], "Closes #1\n\n## Proof\n" + BLOCK + "\n\n**How to verify**\n1. y")

    def test_refuses_when_proof_fails(self):
        with self.assertRaises(job.Refused):
            self.advance(job.Refused("`proof 001-x` failed: no checks.md"))


if __name__ == "__main__":
    unittest.main()
